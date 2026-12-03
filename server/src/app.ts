import express from "express";
import cors from "cors";
import fs from "node:fs";
import path from "node:path";
import type { Db } from "./db.js";
import type { Clock } from "./clock.js";
import type { EventBus } from "./events.js";
import { MiaEngine } from "./mia.js";
import { ScanOrchestrator } from "./orchestrator.js";
import { MockScanSource } from "./providers.js";
import type { SupervisorProvider, ScanSource } from "./types.js";
import type { WeatherService } from "./weather.js";
import { translateAnswerText } from "./translate.js";
import { IlmuClient } from "./ilmu.js";
import {
  AuthService, canEditGoat, canOverrideHealth, canAcknowledgeAlerts,
  canCompleteActions, canVerifyPresence, canView, type SessionUser, type UserRole,
} from "./auth.js";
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
  auth: AuthService;
  weather: WeatherService;
  ilmu?: IlmuClient;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: "8mb" }));

  const { db, clock, bus, mia, orchestrator, supervisor, scanSource, auth, weather } = deps;
  const ilmu = deps.ilmu ?? new IlmuClient();

  const ok = (res: express.Response, data: unknown) => res.json(data);
  const notFound = (res: express.Response, what: string) =>
    res.status(404).json({ error: `${what} not found` });
  const badRequest = (res: express.Response, err: unknown) =>
    res.status(400).json({ error: err instanceof z.ZodError ? err.issues : err instanceof Error ? err.message : String(err) });
  const unauthorized = (res: express.Response) =>
    res.status(401).json({ error: "Authentication required" });
  const forbidden = (res: express.Response) =>
    res.status(403).json({ error: "Insufficient permissions" });

  // ---- auth middleware ----
  const SESSION_COOKIE = "capriguard_session";

  function currentUser(req: express.Request): SessionUser | null {
    const header = req.headers.authorization;
    const cookieToken = (req.headers.cookie ?? "")
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
      ?.slice(SESSION_COOKIE.length + 1);
    // Tests may use a bearer token; browsers use the Http-only cookie.
    const token = header?.startsWith("Bearer ") ? header.slice(7) : cookieToken;
    return auth.getSession(token);
  }

  function requireAuth(req: express.Request, res: express.Response): SessionUser | null {
    const user = currentUser(req);
    if (!user || !canView(user.role)) {
      unauthorized(res);
      return null;
    }
    return user;
  }

  function requireRole(req: express.Request, res: express.Response, check: (r: UserRole) => boolean): SessionUser | null {
    const user = requireAuth(req, res);
    if (!user) return null;
    if (!check(user.role)) {
      forbidden(res);
      return null;
    }
    return user;
  }

  function setSessionCookie(res: express.Response, token: string, maxAgeMs: number) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax${secure}; Path=/; Max-Age=${Math.floor(maxAgeMs / 1000)}`
    );
  }

  // ---- auth endpoints ----
  const loginSchema = z.object({
    username: z.string().min(1).max(100),
    password: z.string().min(1).max(200),
  });

  app.post("/api/auth/login", (req, res) => {
    const ip = req.ip ?? "unknown";
    if (auth.isRateLimited(ip)) {
      return res.status(429).json({ error: "Too many login attempts. Try again later." });
    }
    try {
      const { username, password } = loginSchema.parse(req.body);
      const user = auth.verifyCredentials(username, password);
      if (!user) {
        // Generic message: never reveal whether the account exists.
        return res.status(401).json({ error: "Invalid username or password" });
      }
      auth.clearRateLimit(ip);
      const { token, maxAgeMs } = auth.createSession(user);
      setSessionCookie(res, token, maxAgeMs);
      ok(res, { user: { username: user.username, role: user.role } });
    } catch (err) {
      badRequest(res, err);
    }
  });

  /** One-click Judge / Demo Showcase entry (grants supervisor sandbox access without exposing credentials). */
  app.post("/api/auth/judge-pass", (_req, res) => {
    const demoUser: SessionUser = { id: 0, username: "judge-showcase", role: "supervisor" };
    const { token, maxAgeMs } = auth.createSession(demoUser);
    setSessionCookie(res, token, maxAgeMs);
    ok(res, { user: { username: demoUser.username, role: demoUser.role, language: "en" } });
  });

  app.post("/api/auth/logout", (req, res) => {
    const header = req.headers.authorization;
    const cookieToken = (req.headers.cookie ?? "")
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
      ?.slice(SESSION_COOKIE.length + 1);
    const token = header?.startsWith("Bearer ") ? header.slice(7) : cookieToken;
    auth.destroySession(token);
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
    ok(res, { loggedOut: true });
  });

  app.get("/api/auth/session", (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: "No active session" });
    ok(res, { user: { username: user.username, role: user.role, language: db.getUserLanguage(user.username) } });
  });

  // ---- preferred language (en | zh | ms), persisted on the account ----
  const languageSchema = z.object({ language: z.enum(["en", "zh", "ms"]) });

  app.post("/api/auth/language", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    try {
      const { language } = languageSchema.parse(req.body);
      db.setUserLanguage(user.username, language);
      ok(res, { language });
    } catch (err) {
      badRequest(res, err);
    }
  });

  // --- Goats ---
  app.get("/api/goats", (req, res) => {
    if (!requireAuth(req, res)) return;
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
    if (!requireAuth(req, res)) return;
    const goat = db.getGoat(req.params.id);
    if (!goat) return notFound(res, "Goat");
    const latest = db.getLatestScan(goat.goat_id);
    ok(res, { goat, latest_scan: latest ?? null });
  });

  app.get("/api/goats/:id/history", (req, res) => {
    if (!requireAuth(req, res)) return;
    const goat = db.getGoat(req.params.id);
    if (!goat) return notFound(res, "Goat");
    const limit = Math.min(parseInt(String(req.query.limit ?? "50"), 10) || 50, 200);
    const offset = parseInt(String(req.query.offset ?? "0"), 10) || 0;
    const scans = db.listScansForGoat(goat.goat_id, limit, offset);
    const total = db.countScansForGoat(goat.goat_id);
    const override = db.getActiveHealthOverride(goat.goat_id, clock.now().toISOString());
    ok(res, {
      goat,
      // Effective status = active manual override ?? model status (never overwrites history).
      effectiveHealthStatus: override ? override.status : goat.health_status,
      effectiveSuspectedCondition: override ? override.suspectedCondition : goat.suspected_condition,
      activeHealthOverride: override,
      healthOverrides: db.listHealthOverridesForGoat(goat.goat_id),
      presenceVerifications: db.listPresenceVerificationsForGoat(goat.goat_id),
      audit: db.listAuditForGoat(goat.goat_id),
      scans,
      predictions: db.listPredictionsForGoat(goat.goat_id, limit),
      proof_of_life: db.listProofOfLife(goat.goat_id, limit, offset),
      alerts: db.listAlerts().filter((a) => a.goat_id === goat.goat_id),
      actions: db.listActions().filter((a) => a.goat_id === goat.goat_id),
      pagination: { limit, offset, total },
    });
  });

  // --- Goat editing (owner only) ---
  const goatEditSchema = z.object({
    version: z.number().int().positive(),
    name: z.string().min(1).max(100).optional(),
    breed: z.string().min(1).max(100).optional(),
    sex: z.string().min(1).max(20).optional(),
    age_months: z.number().int().min(0).max(600).optional(),
    tag_id: z.string().min(1).max(50).optional(),
    active: z.boolean().optional(),
    pregnant: z.boolean().optional(),
    days_pregnant: z.number().int().min(0).max(180).optional(),
    // lifecycle status; sold/transferred goats are excluded from MIA by the engine
    lifecycle: z.enum(["active", "isolated", "under_treatment", "transferred", "sold"]).optional(),
    reason: z.string().min(3).max(500),
  });

  const LIFECYCLE_TO_RESTRICTION: Record<string, string> = {
    active: "active", isolated: "isolated", under_treatment: "under_treatment",
    transferred: "transferred", sold: "sold",
  };

  app.patch("/api/goats/:id", (req, res) => {
    const user = requireRole(req, res, canEditGoat);
    if (!user) return;
    const existing = db.getGoat(req.params.id);
    if (!existing) return notFound(res, "Goat");
    try {
      const body = goatEditSchema.parse(req.body);
      const fields: Record<string, string | number | boolean> = {};
      const auditFields: Array<{ field: string; from: string; to: string }> = [];
      if (body.name !== undefined && body.name !== existing.name) {
        auditFields.push({ field: "name", from: existing.name, to: body.name });
        fields.name = body.name;
      }
      if (body.breed !== undefined && body.breed !== existing.breed) {
        auditFields.push({ field: "breed", from: existing.breed, to: body.breed });
        fields.breed = body.breed;
      }
      if (body.sex !== undefined && body.sex !== existing.sex) {
        auditFields.push({ field: "sex", from: existing.sex, to: body.sex });
        fields.sex = body.sex;
      }
      if (body.age_months !== undefined && body.age_months !== existing.age_months) {
        auditFields.push({ field: "age_months", from: String(existing.age_months), to: String(body.age_months) });
        fields.age_months = body.age_months;
      }
      if (body.tag_id !== undefined && body.tag_id !== existing.tag_id) {
        auditFields.push({ field: "tag_id", from: existing.tag_id, to: body.tag_id });
        fields.tag_id = body.tag_id;
      }
      if (body.active !== undefined && body.active !== existing.active) {
        auditFields.push({ field: "active", from: String(existing.active), to: String(body.active) });
        fields.active = body.active;
      }
      if (body.pregnant !== undefined && body.pregnant !== Boolean(existing.pregnant)) {
        auditFields.push({ field: "pregnant", from: String(Boolean(existing.pregnant)), to: String(body.pregnant) });
        fields.pregnant = body.pregnant;
        if (!body.pregnant) fields.days_pregnant = 0;
      }
      if (body.days_pregnant !== undefined && body.days_pregnant !== (existing.days_pregnant ?? 0)) {
        const nextDays = body.pregnant === false ? 0 : body.days_pregnant;
        auditFields.push({ field: "days_pregnant", from: String(existing.days_pregnant ?? 0), to: String(nextDays) });
        fields.days_pregnant = nextDays;
      }
      if (body.lifecycle !== undefined && LIFECYCLE_TO_RESTRICTION[body.lifecycle] !== existing.restriction) {
        const newLifecycle: string = body.lifecycle;
        auditFields.push({ field: "lifecycle", from: existing.restriction ?? "active", to: newLifecycle });
        fields.restriction = LIFECYCLE_TO_RESTRICTION[body.lifecycle]!;
        // Lifecycle drives the active flag for MIA monitoring.
        fields.active = body.lifecycle === "active" || body.lifecycle === "isolated" || body.lifecycle === "under_treatment";
      }
      if (auditFields.length === 0) {
        return res.status(400).json({ error: "No changes supplied" });
      }
      const result = db.updateGoatParams(existing.goat_id, body.version, fields as never);
      if (!result.ok) {
        if (result.conflict) return res.status(409).json({ error: "This goat was modified by someone else. Reload and retry." });
        if (result.duplicateTag) return res.status(409).json({ error: "RFID tag is already assigned to another goat" });
        return notFound(res, "Goat");
      }
      for (const ch of auditFields) {
        db.appendAudit({
          username: user.username, role: user.role, action: "goat_edited",
          goatId: existing.goat_id, field: ch.field, previousValue: ch.from, newValue: ch.to, reason: body.reason,
        });
      }
      if (auditFields.some((c) => c.field === "tag_id")) {
        db.appendAudit({
          username: user.username, role: user.role, action: "rfid_reassigned",
          goatId: existing.goat_id, field: "tag_id", reason: body.reason,
        });
      }
      bus.publish("goat_status", { goat_id: existing.goat_id, reason: "edited" }, clock.now().toISOString());
      ok(res, db.getGoat(existing.goat_id));
    } catch (err) {
      badRequest(res, err);
    }
  });

  // --- Health status override (owner only) ---
  const overrideSchema = z.object({
    status: z.enum(["healthy", "sick", "critical"]),
    suspectedCondition: z.enum(["none", "anemia", "orf", "pneumonia_risk", "unknown"]),
    reason: z.string().min(3).max(500),
    notes: z.string().max(1000).optional(),
    expiresAt: z.string().datetime({ offset: true }).optional(),
  });

  app.post("/api/goats/:id/health-overrides", (req, res) => {
    const user = requireRole(req, res, canOverrideHealth);
    if (!user) return;
    const goat = db.getGoat(req.params.id);
    if (!goat) return notFound(res, "Goat");
    try {
      const body = overrideSchema.parse(req.body);
      const overrideId = `OVR-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      db.insertHealthOverride({
        overrideId,
        goatId: goat.goat_id,
        status: body.status,
        suspectedCondition: body.suspectedCondition,
        reason: body.reason,
        notes: body.notes,
        createdBy: user.username,
        createdAt: clock.now().toISOString(),
        expiresAt: body.expiresAt ?? null,
      });
      db.appendAudit({
        username: user.username, role: user.role, action: "health_override_created",
        goatId: goat.goat_id, field: "effective_health_status",
        previousValue: goat.health_status, newValue: body.status, reason: body.reason,
      });
      bus.publish("goat_status", { goat_id: goat.goat_id, reason: "health_override" }, clock.now().toISOString());
      ok(res, db.getActiveHealthOverride(goat.goat_id, clock.now().toISOString()));
    } catch (err) {
      badRequest(res, err);
    }
  });

  app.post("/api/goats/:id/health-overrides/:overrideId/clear", (req, res) => {
    const user = requireRole(req, res, canOverrideHealth);
    if (!user) return;
    const goat = db.getGoat(req.params.id);
    if (!goat) return notFound(res, "Goat");
    const cleared = db.clearHealthOverride(req.params.overrideId, clock.now().toISOString());
    if (!cleared) return notFound(res, "Override");
    db.appendAudit({
      username: user.username, role: user.role, action: "health_override_cleared",
      goatId: goat.goat_id, field: "effective_health_status", newValue: goat.health_status,
      reason: "Override cleared; model status restored",
    });
    bus.publish("goat_status", { goat_id: goat.goat_id, reason: "health_override_cleared" }, clock.now().toISOString());
    ok(res, { cleared: true, modelStatus: goat.health_status });
  });

  // --- Manual presence verification (owner/supervisor) ---
  const presenceSchema = z.object({
    reason: z.string().min(3).max(500),
    notes: z.string().max(1000).optional(),
  });

  app.post("/api/goats/:id/presence-verifications", (req, res) => {
    const user = requireRole(req, res, canVerifyPresence);
    if (!user) return;
    const goat = db.getGoat(req.params.id);
    if (!goat) return notFound(res, "Goat");
    try {
      const body = presenceSchema.parse(req.body);
      const verificationId = `VER-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      db.insertPresenceVerification({
        verificationId, goatId: goat.goat_id, reason: body.reason,
        notes: body.notes, createdBy: user.username, createdAt: clock.now().toISOString(),
      });
      // A manual verification restores presence WITHOUT touching Last Scan or
      // sensor history; MIA alerts resolve per project rules (goat confirmed present).
      db.updateGoatStatus(goat.goat_id, { presence_status: "present" });
      for (const type of ["MIA", "overdue"]) {
        const active = db.findActiveAlert(goat.goat_id, type);
        if (active) {
          db.resolveAlert(active.alert_id, clock.now().toISOString());
          bus.publish("alert_resolved", { alert_id: active.alert_id, goat_id: goat.goat_id, reason: "manual presence verification" }, clock.now().toISOString());
        }
      }
      db.appendAudit({
        username: user.username, role: user.role, action: "manual_presence_verified",
        goatId: goat.goat_id, field: "presence_status", newValue: "present", reason: body.reason,
      });
      bus.publish("goat_status", { goat_id: goat.goat_id, presence_status: "present", manual: true }, clock.now().toISOString());
      ok(res, { verificationId, verifiedPresent: true, createdAt: clock.now().toISOString(), createdBy: user.username });
    } catch (err) {
      badRequest(res, err);
    }
  });

  app.get("/api/goats/:id/audit", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const goat = db.getGoat(req.params.id);
    if (!goat) return notFound(res, "Goat");
    ok(res, { audit: db.listAuditForGoat(goat.goat_id) });
  });

  // --- Goat registration / removal (owner only) ---
  const registerGoatSchema = z.object({
    name: z.string().min(1).max(100),
    breed: z.string().min(1).max(100),
    sex: z.string().min(1).max(20),
    age_months: z.number().int().min(0).max(600),
    tag_id: z.string().min(1).max(50),
    pregnant: z.boolean().optional(),
    days_pregnant: z.number().int().min(0).max(180).optional(),
  });

  app.post("/api/goats", (req, res) => {
    const user = requireRole(req, res, canEditGoat);
    if (!user) return;
    try {
      const body = registerGoatSchema.parse(req.body);
      const goatId = db.nextGoatId();
      const nowIso = clock.now().toISOString();
      db.insertGoat({
        goat_id: goatId,
        tag_id: body.tag_id,
        name: body.name,
        breed: body.breed,
        sex: body.sex,
        age_months: body.age_months,
        owner_id: `OWNER-${user.id}`,
        registration_time: nowIso,
        active: true,
        restriction: "active",
        last_scan_time: null,
        presence_status: "present",
        health_status: "healthy",
        suspected_condition: "none",
        pregnant: Boolean(body.pregnant),
        days_pregnant: body.pregnant ? (body.days_pregnant ?? 1) : 0,
      });
      db.appendAudit({
        username: user.username, role: user.role, action: "goat_registered",
        goatId, field: "goat_id", newValue: goatId,
        reason: `Registered with RFID ${body.tag_id}`,
      });
      bus.publish("goat_status", { goat_id: goatId, reason: "registered" }, nowIso);
      res.status(201).json(db.getGoat(goatId));
    } catch (err) {
      const msg = err instanceof Error && err.message.includes("UNIQUE") ? "RFID tag is already assigned to another goat" : undefined;
      if (msg) return res.status(409).json({ error: msg });
      badRequest(res, err);
    }
  });

  app.delete("/api/goats/:id", (req, res) => {
    const user = requireRole(req, res, canEditGoat);
    if (!user) return;
    const goat = db.getGoat(req.params.id);
    if (!goat) return notFound(res, "Goat");
    const reasonSchema = z.object({ reason: z.string().min(3).max(500) });
    try {
      const { reason } = reasonSchema.parse(req.body ?? {});
      // Recommended flow is lifecycle=sold/transferred, but hard removal is
      // supported for data-correction cases. History is retained.
      db.deleteGoat(goat.goat_id);
      db.appendAudit({
        username: user.username, role: user.role, action: "goat_removed",
        goatId: goat.goat_id, field: "goat_id", previousValue: `${goat.goat_id} (${goat.name}, ${goat.tag_id})`,
        reason,
      });
      bus.publish("goat_status", { goat_id: goat.goat_id, reason: "removed" }, clock.now().toISOString());
      ok(res, { removed: true, goatId: goat.goat_id, note: "Historical records retained for traceability" });
    } catch (err) {
      badRequest(res, err);
    }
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
  app.get("/api/alerts", (req, res) => {
    if (!requireAuth(req, res)) return;
    ok(res, { alerts: db.listAlerts() });
  });

  app.post("/api/alerts/:id/acknowledge", (req, res) => {
    const user = requireRole(req, res, canAcknowledgeAlerts);
    if (!user) return;
    const alert = db.getAlert(req.params.id);
    if (!alert) return notFound(res, "Alert");
    db.setAlertAcknowledged(alert.alert_id, true);
    db.appendAudit({ username: user.username, role: user.role, action: "alert_acknowledged", goatId: alert.goat_id });
    ok(res, db.getAlert(alert.alert_id));
  });

  app.post("/api/alerts/:id/resolve", (req, res) => {
    const user = requireRole(req, res, canAcknowledgeAlerts);
    if (!user) return;
    const alert = db.getAlert(req.params.id);
    if (!alert) return notFound(res, "Alert");
    db.resolveAlert(alert.alert_id, clock.now().toISOString());
    db.appendAudit({ username: user.username, role: user.role, action: "alert_resolved", goatId: alert.goat_id });
    bus.publish("alert_resolved", { alert_id: alert.alert_id }, clock.now().toISOString());
    ok(res, db.getAlert(alert.alert_id));
  });

  // --- Actions ---
  app.get("/api/actions", (req, res) => {
    if (!requireAuth(req, res)) return;
    ok(res, { actions: db.listActions() });
  });

  const actionUpdateSchema = z.object({
    assigned_to: z.string().min(1).optional(),
    status: z.enum(["pending", "in_progress", "completed"]).optional(),
    notes: z.string().optional(),
  });

  app.patch("/api/actions/:id", (req, res) => {
    const user = requireRole(req, res, canCompleteActions);
    if (!user) return;
    const action = db.getAction(req.params.id);
    if (!action) return notFound(res, "Action");
    try {
      const fields = actionUpdateSchema.parse(req.body);
      db.updateAction(action.action_id, fields);
      db.appendAudit({ username: user.username, role: user.role, action: "action_updated", goatId: action.goat_id });
      bus.publish("action", db.getAction(action.action_id), clock.now().toISOString());
      ok(res, db.getAction(action.action_id));
    } catch (err) {
      badRequest(res, err);
    }
  });

  const completeSchema = z.object({ notes: z.string().optional() });

  app.post("/api/actions/:id/complete", (req, res) => {
    const user = requireRole(req, res, canCompleteActions);
    if (!user) return;
    const action = db.getAction(req.params.id);
    if (!action) return notFound(res, "Action");
    const notes = completeSchema.safeParse(req.body);
    if (!notes.success) return badRequest(res, notes.error);
    db.completeAction(action.action_id, clock.now().toISOString(), notes.data.notes);
    db.appendAudit({ username: user.username, role: user.role, action: "action_completed", goatId: action.goat_id });
    bus.publish("action", db.getAction(action.action_id), clock.now().toISOString());
    ok(res, db.getAction(action.action_id));
  });

  // --- Farm summary + MIA evaluation ---
  app.get("/api/farm/summary", (req, res) => {
    if (!requireAuth(req, res)) return;
    ok(res, db.farmSummary(clock.now().toISOString()));
  });

  // --- Live Kedah weather + KL (UTC+8) wall clock for the 3D sky ---
  app.get("/api/weather", async (_req, res) => {
    const w = await weather.current();
    // Malaysia runs a single fixed UTC+8 zone (no DST), so KL time is a
    // constant offset from UTC regardless of the host machine's zone.
    const klNow = new Date(Date.now() + 8 * 3600 * 1000);
    ok(res, {
      weather: w,
      // Components the HUD needs without any client-side Date guessing.
      kl_time: klNow.toISOString(),
      kl_hour: klNow.getUTCHours(),
      kl_minute: klNow.getUTCMinutes(),
      kl_second: klNow.getUTCSeconds(),
    });
  });

  app.post("/api/farm/evaluate-mia", (_req, res) => {
    const created = mia.evaluateAll();
    ok(res, { created_alerts: created, evaluated_at: clock.now().toISOString() });
  });

  // --- Supervisor chat: conversations persisted in SQLite, answers streamed ---
  const chatSchema = z.object({
    question: z.string().min(1).max(1000),
    session_id: z.string().min(1).max(64),
  });

  function farmContext() {
    // Latest screening confidence per goat (top score of newest prediction).
    const confidences: Record<string, number | undefined> = {};
    for (const g of db.listGoats()) {
      const pred = db.listPredictionsForGoat(g.goat_id, 1)[0];
      if (pred && pred.confidence_scores) {
        const c = pred.confidence_scores;
        confidences[g.goat_id] = Math.max(c.healthy, c.anemia, c.orf, c.pneumonia_risk);
      }
    }
    return {
      summary: db.farmSummary(clock.now().toISOString()),
      goats: db.listGoats(),
      alerts: db.listAlerts(),
      actions: db.listActions(),
      confidences,
    };
  }

  // List/create conversations for the signed-in operator.
  app.get("/api/supervisor/sessions", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    ok(res, { sessions: db.listChatSessions(user.username) });
  });

  app.post("/api/supervisor/sessions", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const sessionId = `cs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    db.createChatSession(sessionId, user.username, "New conversation", clock.now().toISOString());
    ok(res, { session_id: sessionId });
  });

  app.get("/api/supervisor/sessions/:id/messages", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (!db.getChatSession(req.params.id, user.username)) return notFound(res, "Session");
    ok(res, { messages: db.listChatMessages(req.params.id), memos: db.listChatMemos(req.params.id) });
  });

  app.delete("/api/supervisor/sessions/:id", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    ok(res, { deleted: db.deleteChatSession(req.params.id, user.username) });
  });

  app.post("/api/supervisor/sessions/:id/memos", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const session = db.getChatSession(req.params.id, user.username);
    if (!session) return notFound(res, "Session");
    const body = z.object({ text: z.string().min(1).max(500) }).safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    db.addChatMemo(req.params.id, body.data.text, clock.now().toISOString());
    db.touchChatSession(req.params.id, clock.now().toISOString());
    ok(res, { memos: db.listChatMemos(req.params.id) });
  });

  // Streamed answer. The request carries only the session id and this question;
  // history lives in the database. Client abort (stop button) ends generation.
  app.post("/api/supervisor/chat", async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    try {
      const { question, session_id: sessionId } = chatSchema.parse(req.body);
      let session = db.getChatSession(sessionId, user.username);
      if (!session) {
        // Auto-create on first use so the client only ever posts id + question.
        db.createChatSession(sessionId, user.username, question.slice(0, 60), clock.now().toISOString());
        session = db.getChatSession(sessionId, user.username);
      }
      db.appendChatMessage({ sessionId, role: "user", text: question, createdAt: clock.now().toISOString() });
      db.touchChatSession(sessionId, clock.now().toISOString(), question.slice(0, 60));

      // Answer renders in the operator's saved language; stored verbatim
      // English stays queryable, only the streamed text is translated.
      const lang = (db.getUserLanguage(user.username) ?? "en") as "en" | "zh" | "ms";
      const ans = await supervisor.answer(question, farmContext(), { lang });
      const usedNativeIlmu = Boolean(ans.modelUsed && ans.modelUsed !== "rule-based-fallback");
      const fullText = lang === "en" || usedNativeIlmu
        ? (ans.text ?? ans.answer ?? "")
        : translateAnswerText(ans.text ?? ans.answer ?? "", lang);
      const answerJson = JSON.stringify(ans);

      // SSE stream: segments flow to the client as they are produced.
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      });
      const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

      send("start", { session_id: sessionId });

      // Segment on sentence boundaries so each push is a natural reading chunk.
      const segments = fullText.match(/[^.!?]+[.!?]*\s*/g) ?? [fullText];
      let streamed = "";
      let aborted = false;
      const abort = () => { aborted = true; };
      // Client disconnect: either raw socket close or res 'close' after headers.
      req.on("close", abort);
      res.on("close", abort);
      // Track writability: a closed connection rejects writes silently.
      const connAlive = () => !aborted && res.writableEnded === false && res.destroyed === false;

      for (const seg of segments) {
        if (!connAlive()) { aborted = true; break; }
        streamed += seg;
        send("delta", { text: seg });
        // Small cadence so streaming is visible even for short answers.
        await new Promise((r) => setTimeout(r, 60));
      }

      // Always persist the answer (full or partial) so history stays intact.
      if (aborted) {
        // Half-finished answer is persisted and flagged as stopped.
        const msgId = db.appendChatMessage({
          sessionId, role: "bot", text: streamed, answerJson: JSON.stringify({ ...ans, text: streamed, answer: streamed, stopped: true }),
          stopped: true, createdAt: clock.now().toISOString(),
        });
        if (connAlive()) send("stopped", { message_id: msgId, text: streamed });
      } else {
        const msgId = db.appendChatMessage({
          sessionId, role: "bot", text: fullText, answerJson, createdAt: clock.now().toISOString(),
        });
        send("done", { message_id: msgId, answer: ans });
      }
      db.touchChatSession(sessionId, clock.now().toISOString());
      res.end();
    } catch (err) {
      if (!res.headersSent) badRequest(res, err);
      else res.end();
    }
  });

  // Regenerate: drop the trailing answer (and its question) and re-ask.
  app.post("/api/supervisor/chat/:sessionId/regenerate", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const session = db.getChatSession(req.params.sessionId, user.username);
    if (!session) return notFound(res, "Session");
    const removed = db.deleteTrailingAnswer(req.params.sessionId, true);
    const messages = db.listChatMessages(req.params.sessionId);
    const lastQuestion = [...messages].reverse().find((m) => m.role === "user")?.text;
    ok(res, { removed, question: lastQuestion ?? null });
  });

  // --- Gestation AI Prediction & 1-Week Pre-Kidding Alerts ---
  app.get("/api/gestation/alerts", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const nowIso = clock.now().toISOString();
    const pregnantGoats = db.listGoats().filter((g) => g.pregnant);
    const alerts = pregnantGoats
      .map((g) => {
        const days = g.days_pregnant ?? 0;
        const remaining = Math.max(0, 150 - days);
        const dueDate = new Date(Date.parse(nowIso) + remaining * 86400 * 1000).toISOString().slice(0, 10);
        return {
          goat_id: g.goat_id,
          name: g.name,
          breed: g.breed,
          days_pregnant: days,
          days_remaining: remaining,
          expected_due_date: dueDate,
          pre_kidding_alert: remaining <= 7,
        };
      })
      .sort((a, b) => a.days_remaining - b.days_remaining);
    ok(res, { alerts, urgent_count: alerts.filter((a) => a.pre_kidding_alert).length });
  });

  app.post("/api/gestation/predict", async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    try {
      const { goat_id } = z.object({ goat_id: z.string().min(1).max(32) }).parse(req.body);
      const goat = db.getGoat(goat_id);
      if (!goat) return notFound(res, "Goat");
      const scans = db.listScansForGoat(goat_id, 5, 0);
      const recentTemps = scans
        .map((s) => s.temperature_c)
        .filter((t): t is number => typeof t === "number");
      const lang = (db.getUserLanguage(user.username) ?? "en") as "en" | "ms" | "zh";
      const prediction = await ilmu.predictGestation({
        goat,
        recentTemps,
        nowIso: clock.now().toISOString(),
        lang,
      });
      ok(res, prediction);
    } catch (err) {
      badRequest(res, err);
    }
  });

  // --- ILMU Vision Screening (ilmu-vision-v1.3) ---
  const visionSchema = z.object({
    imageBase64: z.string().min(10).max(8_000_000),
    mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]).default("image/jpeg"),
    goatId: z.string().max(32).optional(),
    notes: z.string().max(400).optional(),
  });

  app.post("/api/vision/screen", async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    try {
      const input = visionSchema.parse(req.body);
      const cleanBase64 = input.imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, "");
      const result = await ilmu.analyzeGoatImage({
        imageBase64: cleanBase64,
        mediaType: input.mediaType,
        goatId: input.goatId,
        notes: input.notes,
      });
      bus.publish(
        "goat_status",
        {
          goat_id: input.goatId ?? null,
          predicted_condition: result.predicted_condition,
          model_version: result.model_version,
        },
        clock.now().toISOString()
      );
      ok(res, result);
    } catch (err) {
      badRequest(res, err);
    }
  });

  // --- Real User Field Check-in (PDPA-safe 30-goat pilot proof log) ---
  interface FieldCheckin {
    id: string;
    goat_id: string;
    operator_alias: string;
    observation: string;
    status_seen: "healthy" | "needs_attention" | "verified_present";
    consent_confirmed: boolean;
    created_at: string;
  }
  const checkinPath = path.resolve("./data/field_checkins.json");
  const loadCheckins = (): FieldCheckin[] => {
    try {
      if (fs.existsSync(checkinPath)) {
        const parsed = JSON.parse(fs.readFileSync(checkinPath, "utf-8"));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch { /* ignore read errors */ }
    return [];
  };
  const fieldCheckins: FieldCheckin[] = loadCheckins();

  app.get("/api/field/checkins", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    ok(res, { checkins: fieldCheckins.slice(-50).reverse(), total: fieldCheckins.length });
  });

  const checkinSchema = z.object({
    goat_id: z.string().min(1).max(32),
    operator_alias: z.string().min(2).max(40),
    observation: z.string().min(3).max(280),
    status_seen: z.enum(["healthy", "needs_attention", "verified_present"]),
    consent_confirmed: z.literal(true),
  });

  app.post("/api/field/checkin", (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    try {
      const data = checkinSchema.parse(req.body);
      const entry: FieldCheckin = {
        id: `fc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        ...data,
        created_at: new Date().toISOString(),
      };
      fieldCheckins.push(entry);
      try {
        fs.mkdirSync(path.dirname(checkinPath), { recursive: true });
        fs.writeFileSync(checkinPath, JSON.stringify(fieldCheckins, null, 2));
      } catch { /* non-fatal in read-only test envs */ }
      bus.publish("action", { kind: "field_checkin", goat_id: entry.goat_id }, entry.created_at);
      ok(res, { checkin: entry, total: fieldCheckins.length });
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

  // Serve built client bundle in production (single-URL deployment)
  const clientDist = [path.resolve("../client/dist"), path.resolve("./client/dist")].find((p) =>
    fs.existsSync(path.join(p, "index.html"))
  );
  if (clientDist) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api(?:\/|$)|\/ws(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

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
