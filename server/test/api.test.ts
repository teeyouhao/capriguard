import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app.js";
import { Db } from "../src/db.js";
import { DatasetClock } from "../src/clock.js";
import { EventBus } from "../src/events.js";
import { MiaEngine } from "../src/mia.js";
import { ScanOrchestrator } from "../src/orchestrator.js";
import { MockMLProvider, MockScanSource } from "../src/providers.js";
import { RuleBasedSupervisorProvider } from "../src/supervisor.js";
import { validateDataset } from "../src/validation.js";
import type { FarmDataset } from "../src/types.js";

const DATASET_PATH = path.resolve(__dirname, "../data/capriguard_mock_data.json");

let server: http.Server;
let baseUrl: string;
let db: Db;

async function api(method: string, url: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(`${baseUrl}${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

beforeAll(async () => {
  const raw = validateDataset(JSON.parse(fs.readFileSync(DATASET_PATH, "utf-8"))) as FarmDataset;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "capriguard-api-"));
  db = new Db(path.join(dir, "api.db"));
  db.seed(raw);
  db.setReaderStatus("online");
  const clock = new DatasetClock(new Date(raw.metadata.generated_at));
  const bus = new EventBus();
  const mia = new MiaEngine(db, clock, { overdueAfterHours: 8, missingAfterHours: 12 }, bus);
  const ml = new MockMLProvider((goatId) => {
    const p = db.listPredictionsForGoat(goatId, 1)[0];
    return [{
      scan_id: p?.scan_id ?? "SCAN-X",
      predicted_condition: p?.predicted_condition === "healthy" ? ("none" as const) : (p?.predicted_condition ?? "none"),
      confidence_scores: p?.confidence_scores ?? { healthy: 0.9, anemia: 0.05, orf: 0.03, pneumonia_risk: 0.02 },
      famacha_score: p?.famacha_score ?? 1,
      image_quality_score: p?.image_quality_score ?? 0.9,
      requires_review: p?.requires_review ?? false,
      model_version: "capriguard-v1",
    }];
  });
  const orchestrator = new ScanOrchestrator(db, clock, ml, bus, { lowConfidenceThreshold: 0.55 });
  mia.evaluateAll();
  const app = createApp({
    db, clock, bus, mia, orchestrator,
    supervisor: new RuleBasedSupervisorProvider(),
    scanSource: new MockScanSource(() => "RFID-0001"),
    lowConfidenceThreshold: 0.55,
  });
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, () => resolve()));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
});

describe("goat endpoints", () => {
  it("GET /api/goats returns 30 goats", async () => {
    const { status, json } = await api("GET", "/api/goats");
    expect(status).toBe(200);
    expect(json.goats.length).toBe(30);
  });
  it("filters by presence", async () => {
    const { json } = await api("GET", "/api/goats?presence=missing");
    expect(json.goats.map((g: any) => g.goat_id)).toEqual(["G014"]);
  });
  it("filters by health and condition, sorts by severity", async () => {
    const { json } = await api("GET", "/api/goats?health=sick");
    expect(json.count).toBe(3);
    const sev = await api("GET", "/api/goats?sort=severity");
    expect(sev.json.goats[0].goat_id).toMatch(/G0(14|21|27)/);
  });
  it("searches by goat id and tag", async () => {
    const { json } = await api("GET", "/api/goats?q=RFID-0007");
    expect(json.goats[0].goat_id).toBe("G007");
  });
  it("GET /api/goats/:id returns goat + latest scan; 404 for unknown", async () => {
    const { json } = await api("GET", "/api/goats/G001");
    expect(json.goat.tag_id).toBe("RFID-0001");
    expect(json.latest_scan.scan_id).toBeTruthy();
    const nf = await api("GET", "/api/goats/G999");
    expect(nf.status).toBe(404);
  });
  it("GET /api/goats/:id/history paginates", async () => {
    const { json } = await api("GET", "/api/goats/G001/history?limit=2&offset=0");
    expect(json.scans.length).toBe(2);
    expect(json.pagination.total).toBeGreaterThan(2);
    expect(json.proof_of_life.length).toBe(2);
  });
});

describe("alerts and actions", () => {
  it("acknowledges and resolves alerts", async () => {
    const list = (await api("GET", "/api/alerts")).json.alerts;
    const alert = list[0];
    const ack = await api("POST", `/api/alerts/${alert.alert_id}/acknowledge`);
    expect(ack.json.acknowledged).toBe(true);
    const resolved = await api("POST", `/api/alerts/${alert.alert_id}/resolve`);
    expect(resolved.json.resolved).toBe(true);
    const nf = await api("POST", "/api/alerts/ALT-999/resolve");
    expect(nf.status).toBe(404);
  });
  it("completes actions with notes", async () => {
    const list = (await api("GET", "/api/actions")).json.actions;
    const action = list[0];
    const done = await api("POST", `/api/actions/${action.action_id}/complete`, { notes: "Done by test" });
    expect(done.json.status).toBe("completed");
    expect(done.json.notes).toBe("Done by test");
    expect(done.json.completed_at).toBeTruthy();
  });
  it("updates action assignee/status/notes via PATCH", async () => {
    const list = (await api("GET", "/api/actions")).json.actions;
    const action = list.find((a: any) => a.status !== "completed");
    const upd = await api("PATCH", `/api/actions/${action.action_id}`, { assigned_to: "Hanz", status: "in_progress", notes: "working" });
    expect(upd.json.assigned_to).toBe("Hanz");
    expect(upd.json.status).toBe("in_progress");
  });
});

describe("farm summary", () => {
  it("matches dataset distribution", async () => {
    const { json } = await api("GET", "/api/farm/summary");
    expect(json.total_goats).toBe(30);
    expect(json.presence).toEqual({ present: 28, overdue: 1, missing: 1 });
    expect(json.health).toEqual({ healthy: 25, sick: 3, critical: 2 });
  });
});

describe("scan ingestion", () => {
  it("POST /api/scans ingests a new RFID scan", async () => {
    const before = db.farmSummary(new Date().toISOString()).generated_at;
    const { status, json } = await api("POST", "/api/scans", {
      tag_id: "RFID-0001",
      temperature_c: 39.1,
      temperature_quality: "valid",
    });
    expect(status).toBe(201);
    expect(json.scan_status).toBe("completed");
    expect(before).toBeTruthy();
  });
  it("rejects malformed input", async () => {
    const { status } = await api("POST", "/api/scans", { temperature_c: 39 });
    expect(status).toBe(400);
  });
  it("POST /api/inference works through the mock scan source", async () => {
    const { status, json } = await api("POST", "/api/inference");
    expect(status).toBe(201);
    expect(json.goat_id).toBe("G001");
  });
});

describe("supervisor", () => {
  it("answers presence questions from records", async () => {
    const { json } = await api("POST", "/api/supervisor/chat", { question: "How many goats are present?" });
    expect(json.supported).toBe(true);
    expect(json.answer).toMatch(/28/);
    expect(json.sources.length).toBeGreaterThan(0);
  });
  it("explains a goat classification", async () => {
    const { json } = await api("POST", "/api/supervisor/chat", { question: "Why was G014 classified as critical?" });
    expect(json.answer).toMatch(/G014/);
    expect(json.answer).toMatch(/Last Scan|missing|screening/i);
  });
  it("returns a safe fallback for unsupported questions", async () => {
    const { json } = await api("POST", "/api/supervisor/chat", { question: "What is the weather on Mars?" });
    expect(json.supported).toBe(false);
  });
});
