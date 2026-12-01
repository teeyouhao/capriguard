import express from "express";
import cors from "cors";
import type { Db } from "./db.js";
import type { Clock } from "./clock.js";
import type { EventBus } from "./events.js";
import { MiaEngine } from "./mia.js";
import { ScanOrchestrator } from "./orchestrator.js";
import { MockScanSource } from "./providers.js";
import type { SupervisorProvider, ScanSource } from "./types.js";
import { z } from "zod";

export interface AppDeps {
  db: Db;
  clock: Clock;
  bus: EventBus;
  mia: MiaEngine;
  orchestrator: ScanOrchestrator;
  supervisor: SupervisorProvider;
  scanSource: ScanSource;
  lowConfidenceThreshold: number;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const { db, clock, bus, mia, orchestrator, supervisor, scanSource } = deps;

  const ok = (res: express.Response, data: unknown) => res.json(data);
  const notFound = (res: express.Response, what: string) =>
    res.status(404).json({ error: `${what} not found` });
  const badRequest = (res: express.Response, err: unknown) =>
    res.status(400).json({ error: err instanceof z.ZodError ? err.issues : err instanceof Error ? err.message : String(err) });

  // --- Goats ---
  app.get("/api/goats", (req, res) => {
    let goats = db.listGoats();
    const { presence, health, condition, sort, q } = req.query as Record<string, string | undefined>;
    if (presence) goats = goats.filter((g) => g.presence_status === presence);
    if (health) goats = goats.filter((g) => g.health_status === health);
    if (condition) goats = goats.filter((g) => g.suspected_condition === condition);
    if (q) {
      const needle = q.toLowerCase();
      goats = goats.filter((g) => g.goat_id.toLowerCase().includes(needle) || g.tag_id.toLowerCase().includes(needle));
    }
    if (sort === "last_scan") goats.sort((a, b) => (b.last_scan_time ?? "").localeCompare(a.last_scan_time ?? ""));
    else if (sort === "severity") goats.sort((a, b) => severityRank(b) - severityRank(a));
    ok(res, { goats, count: goats.length });
  });

  app.get("/api/goats/:id", (req, res) => {
    const goat = db.getGoat(req.params.id);
    if (!goat) return notFound(res, "Goat");
    const latest = db.getLatestScan(goat.goat_id);
    ok(res, { goat, latest_scan: latest ?? null });
  });

  app.get("/api/goats/:id/history", (req, res) => {
    const goat = db.getGoat(req.params.id);
    if (!goat) return notFound(res, "Goat");
    const limit = Math.min(parseInt(String(req.query.limit ?? "50"), 10) || 50, 200);
    const offset = parseInt(String(req.query.offset ?? "0"), 10) || 0;
    const scans = db.listScansForGoat(goat.goat_id, limit, offset);
    const total = db.countScansForGoat(goat.goat_id);
    ok(res, {
      goat,
      scans,
      predictions: db.listPredictionsForGoat(goat.goat_id, limit),
      proof_of_life: db.listProofOfLife(goat.goat_id, limit, offset),
      alerts: db.listAlerts().filter((a) => a.goat_id === goat.goat_id),
      actions: db.listActions().filter((a) => a.goat_id === goat.goat_id),
      pagination: { limit, offset, total },
    });
  });

  // --- Scans ---
  const newScanSchema = z.object({
    tag_id: z.string().min(1),
    time_scan: z.string().datetime({ offset: true }).optional(),
    rfid_reader_id: z.string().min(1).default("TROUGH-01"),
    location: z.string().min(1).default("feeding_zone"),
    temperature_c: z.number().nullable().default(null),
    temperature_quality: z.enum(["valid", "invalid", "missing"]).default("valid"),
  });

  app.post("/api/scans", async (req, res) => {
    try {
      const raw = newScanSchema.parse(req.body);
      const scanInput = {
        tag_id: raw.tag_id,
        time_scan: raw.time_scan ?? clock.now().toISOString(),
        rfid_reader_id: raw.rfid_reader_id,
        location: raw.location,
        temperature_c: raw.temperature_c,
        temperature_quality: raw.temperature_quality,
      };
      const result = await orchestrator.process(scanInput);
      if ("error" in result) return res.status(404).json(result);
      res.status(201).json(result);
    } catch (err) {
      badRequest(res, err);
    }
  });

  app.get("/api/scans/:id", (req, res) => {
    const scan = db.getScan(req.params.id);
    if (!scan) return notFound(res, "Scan");
    ok(res, scan);
  });

  // --- Inference (hardware scan source entry point) ---
  app.post("/api/inference", async (_req, res) => {
    try {
      const raw = await scanSource.receiveScan();
      const result = await orchestrator.process(raw);
      if ("error" in result) return res.status(404).json(result);
      res.status(201).json(result);
    } catch (err) {
      badRequest(res, err);
    }
  });

  // --- Alerts ---
  app.get("/api/alerts", (_req, res) => {
    ok(res, { alerts: db.listAlerts() });
  });

  app.post("/api/alerts/:id/acknowledge", (req, res) => {
    const alert = db.getAlert(req.params.id);
    if (!alert) return notFound(res, "Alert");
    db.setAlertAcknowledged(alert.alert_id, true);
    ok(res, db.getAlert(alert.alert_id));
  });

  app.post("/api/alerts/:id/resolve", (req, res) => {
    const alert = db.getAlert(req.params.id);
    if (!alert) return notFound(res, "Alert");
    db.resolveAlert(alert.alert_id, clock.now().toISOString());
    bus.publish("alert_resolved", { alert_id: alert.alert_id }, clock.now().toISOString());
    ok(res, db.getAlert(alert.alert_id));
  });

  // --- Actions ---
  app.get("/api/actions", (_req, res) => {
    ok(res, { actions: db.listActions() });
  });

  const actionUpdateSchema = z.object({
    assigned_to: z.string().min(1).optional(),
    status: z.enum(["pending", "in_progress", "completed"]).optional(),
    notes: z.string().optional(),
  });

  app.patch("/api/actions/:id", (req, res) => {
    const action = db.getAction(req.params.id);
    if (!action) return notFound(res, "Action");
    try {
      const fields = actionUpdateSchema.parse(req.body);
      db.updateAction(action.action_id, fields);
      bus.publish("action", db.getAction(action.action_id), clock.now().toISOString());
      ok(res, db.getAction(action.action_id));
    } catch (err) {
      badRequest(res, err);
    }
  });

  const completeSchema = z.object({ notes: z.string().optional() });

  app.post("/api/actions/:id/complete", (req, res) => {
    const action = db.getAction(req.params.id);
    if (!action) return notFound(res, "Action");
    const notes = completeSchema.safeParse(req.body);
    if (!notes.success) return badRequest(res, notes.error);
    db.completeAction(action.action_id, clock.now().toISOString(), notes.data.notes);
    bus.publish("action", db.getAction(action.action_id), clock.now().toISOString());
    ok(res, db.getAction(action.action_id));
  });

  // --- Farm summary + MIA evaluation ---
  app.get("/api/farm/summary", (_req, res) => {
    ok(res, db.farmSummary(clock.now().toISOString()));
  });

  app.post("/api/farm/evaluate-mia", (_req, res) => {
    const created = mia.evaluateAll();
    ok(res, { created_alerts: created, evaluated_at: clock.now().toISOString() });
  });

  // --- Supervisor ---
  const chatSchema = z.object({ question: z.string().min(1).max(1000) });

  app.post("/api/supervisor/chat", async (req, res) => {
    try {
      const { question } = chatSchema.parse(req.body);
      // Latest screening confidence per goat (top score of newest prediction).
      const confidences: Record<string, number | undefined> = {};
      for (const g of db.listGoats()) {
        const pred = db.listPredictionsForGoat(g.goat_id, 1)[0];
        if (pred && pred.confidence_scores) {
          const c = pred.confidence_scores;
          confidences[g.goat_id] = Math.max(c.healthy, c.anemia, c.orf, c.pneumonia_risk);
        }
      }
      const ctx = {
        summary: db.farmSummary(clock.now().toISOString()),
        goats: db.listGoats(),
        alerts: db.listAlerts(),
        actions: db.listActions(),
        confidences,
      };
      ok(res, await supervisor.answer(question, ctx));
    } catch (err) {
      badRequest(res, err);
    }
  });

  // --- Real-time events (SSE) ---
  app.get("/api/events", (req, res) => {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    res.write(`data: ${JSON.stringify({ type: "connected" })}\n\n`);
    const listener = (evt: unknown) => {
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
    };
    bus.on("event", listener);
    req.on("close", () => bus.off("event", listener));
  });

  return app;
}

function severityRank(g: { presence_status: string; health_status: string; suspected_condition: string }): number {
  let r = 0;
  if (g.presence_status === "missing") r += 4;
  if (g.presence_status === "overdue") r += 1;
  if (g.health_status === "critical") r += 3;
  if (g.health_status === "sick") r += 2;
  if (g.suspected_condition !== "none") r += 1;
  return r;
}
