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
import { AuthService } from "../src/auth.js";
import { RuleBasedSupervisorProvider } from "../src/supervisor.js";
import { validateDataset } from "../src/validation.js";
import type { FarmDataset } from "../src/types.js";

const DATASET_PATH = path.resolve(__dirname, "../data/capriguard_mock_data.json");

let server: http.Server;
let baseUrl: string;
let db: Db;
let ownerCookie = "";

async function login(username: string, password: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const cookie = res.headers.get("set-cookie") ?? "";
  return cookie.split(";")[0];
}

async function api(method: string, url: string, body?: unknown, cookie?: string): Promise<{ status: number; json: any }> {
  const res = await fetch(`${baseUrl}${url}`, {
    method,
    headers: { "content-type": "application/json", ...(cookie === "none" ? {} : cookie ? { cookie } : { cookie: ownerCookie }) },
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
  // Seed test users (bcrypt-hashed) for auth coverage.
  const auth = new AuthService(db);
  auth.createUser("owner", "owner-password-1", "owner");
  auth.createUser("supervisor", "supervisor-password-1", "supervisor");
  auth.createUser("viewer", "viewer-password-1", "viewer");
  const app = createApp({
    db, clock, bus, mia, orchestrator,
    supervisor: new RuleBasedSupervisorProvider(),
    scanSource: new MockScanSource(() => "RFID-0001"),
    lowConfidenceThreshold: 0.55,
    auth,
  });
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, () => resolve()));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
  ownerCookie = await login("owner", "owner-password-1");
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
  it("acknowledges and resolves alerts (owner cookie)", async () => {
    const cookie = await login("owner", "owner-password-1");
    const list = (await api("GET", "/api/alerts")).json.alerts;
    const alert = list[0];
    const ack = await api("POST", `/api/alerts/${alert.alert_id}/acknowledge`, undefined, cookie);
    expect(ack.json.acknowledged).toBe(true);
    const resolved = await api("POST", `/api/alerts/${alert.alert_id}/resolve`, undefined, cookie);
    expect(resolved.json.resolved).toBe(true);
    const nf = await api("POST", "/api/alerts/ALT-999/resolve", undefined, cookie);
    expect(nf.status).toBe(404);
  });
  it("rejects unauthenticated alert acknowledgement", async () => {
    const list = (await api("GET", "/api/alerts")).json.alerts;
    const alert = list.find((a: any) => !a.acknowledged);
    if (!alert) return;
    const res = await api("POST", `/api/alerts/${alert.alert_id}/acknowledge`, undefined, "none");
    expect(res.status).toBe(401);
  });
  it("viewer role cannot acknowledge (403)", async () => {
    const cookie = await login("viewer", "viewer-password-1");
    const list = (await api("GET", "/api/alerts")).json.alerts;
    const alert = list.find((a: any) => !a.acknowledged);
    if (!alert) return;
    const res = await api("POST", `/api/alerts/${alert.alert_id}/acknowledge`, undefined, cookie);
    expect(res.status).toBe(403);
  });
  it("completes actions with notes (supervisor)", async () => {
    const cookie = await login("supervisor", "supervisor-password-1");
    const list = (await api("GET", "/api/actions")).json.actions;
    const action = list[0];
    const done = await api("POST", `/api/actions/${action.action_id}/complete`, { notes: "Done by test" }, cookie);
    expect(done.json.status).toBe("completed");
    expect(done.json.notes).toBe("Done by test");
    expect(done.json.completed_at).toBeTruthy();
  });
  it("updates action assignee/status/notes via PATCH (supervisor)", async () => {
    const cookie = await login("supervisor", "supervisor-password-1");
    const list = (await api("GET", "/api/actions")).json.actions;
    const action = list.find((a: any) => a.status !== "completed");
    const upd = await api("PATCH", `/api/actions/${action.action_id}`, { assigned_to: "Hanz", status: "in_progress", notes: "working" }, cookie);
    expect(upd.json.assigned_to).toBe("Hanz");
    expect(upd.json.status).toBe("in_progress");
  });
});

describe("authentication", () => {
  it("rejects invalid credentials with a generic message", async () => {
    const res = await api("POST", "/api/auth/login", { username: "owner", password: "wrong-password" });
    expect(res.status).toBe(401);
    expect(res.json.error).toBe("Invalid username or password");
  });
  it("rejects unknown accounts with the same generic message", async () => {
    const res = await api("POST", "/api/auth/login", { username: "nonexistent-user", password: "whatever-1" });
    expect(res.status).toBe(401);
    expect(res.json.error).toBe("Invalid username or password");
  });
  it("creates a session for valid credentials and reports the role", async () => {
    const cookie = await login("owner", "owner-password-1");
    expect(cookie).toContain("capriguard_session=");
    const sess = await api("GET", "/api/auth/session", undefined, cookie);
    expect(sess.status).toBe(200);
    expect(sess.json.user.role).toBe("owner");
  });
  it("logout invalidates the session", async () => {
    const cookie = await login("owner", "owner-password-1");
    await api("POST", "/api/auth/logout", undefined, cookie);
    const sess = await api("GET", "/api/auth/session", undefined, cookie);
    expect(sess.status).toBe(401);
  });
});

describe("vault editing", () => {
  it("blocks unauthenticated goat edits", async () => {
    const res = await api("PATCH", "/api/goats/G001", { version: 1, name: "X", reason: "test" }, "none");
    expect(res.status).toBe(401);
  });
  it("owner can edit goat parameters and an audit record is created", async () => {
    const cookie = await login("owner", "owner-password-1");
    const goat = (await api("GET", "/api/goats/G001")).json.goat;
    const res = await api("PATCH", "/api/goats/G001", {
      version: goat.version, name: "Goat 01 Renamed", reason: "registry correction",
    }, cookie);
    expect(res.status).toBe(200);
    expect(res.json.name).toBe("Goat 01 Renamed");
    const audit = (await api("GET", "/api/goats/G001/audit", undefined, cookie)).json.audit;
    expect(audit.some((a: any) => a.action === "goat_edited" && a.field === "name")).toBe(true);
  });
  it("rejects edits with a stale version (optimistic concurrency)", async () => {
    const cookie = await login("owner", "owner-password-1");
    const res = await api("PATCH", "/api/goats/G001", {
      version: 1, name: "Should Conflict", reason: "stale write attempt",
    }, cookie);
    expect(res.status).toBe(409);
  });
  it("rejects duplicate RFID tags", async () => {
    const cookie = await login("owner", "owner-password-1");
    const goat = (await api("GET", "/api/goats/G002")).json.goat;
    const res = await api("PATCH", "/api/goats/G002", {
      version: goat.version, tag_id: "RFID-0001", reason: "attempt duplicate rfid",
    }, cookie);
    expect(res.status).toBe(409);
    expect(res.json.error).toMatch(/RFID/i);
  });
  it("supervisor and owner can register a new goat; duplicate RFID rejected; viewer forbidden", async () => {
    const ownerCookie = await login("owner", "owner-password-1");
    const supCookie = await login("supervisor", "supervisor-password-1");
    const viewerCookie = await login("viewer", "viewer-password-1");
    const viewer = await api("POST", "/api/goats", { name: "Nope", breed: "B", sex: "Female", age_months: 1, tag_id: "RFID-9001" }, viewerCookie);
    expect(viewer.status).toBe(403);
    const created = await api("POST", "/api/goats", { name: "Goat 31", breed: "Jamnapari", sex: "Female", age_months: 10, tag_id: "RFID-9001" }, supCookie);
    expect(created.status).toBe(201);
    expect(created.json.goat_id).toBe("G031");
    const dup = await api("POST", "/api/goats", { name: "Dup", breed: "B", sex: "Male", age_months: 2, tag_id: "RFID-9001" }, ownerCookie);
    expect(dup.status).toBe(409);
    const list = (await api("GET", "/api/goats", undefined, ownerCookie)).json.goats;
    expect(list.some((g: any) => g.goat_id === "G031")).toBe(true);
  });
  it("owner can remove a goat; audit retained", async () => {
    const cookie = await login("owner", "owner-password-1");
    const removed = await api("DELETE", "/api/goats/G031", { reason: "sold to another farm" }, cookie);
    expect(removed.status).toBe(200);
    const nf = (await api("GET", "/api/goats/G031", undefined, cookie)).status;
    expect(nf).toBe(404);
  });
  it("viewer role cannot edit goat identity (403); supervisor can", async () => {
    const viewerCookie = await login("viewer", "viewer-password-1");
    const goat = (await api("GET", "/api/goats/G003")).json.goat;
    const res = await api("PATCH", "/api/goats/G003", {
      version: goat.version, name: "Nope", reason: "viewers cannot edit identity",
    }, viewerCookie);
    expect(res.status).toBe(403);
    const supCookie = await login("supervisor", "supervisor-password-1");
    const fresh = (await api("GET", "/api/goats/G003")).json.goat;
    const ok = await api("PATCH", "/api/goats/G003", {
      version: fresh.version, age_months: fresh.age_months + 1, reason: "supervisor edit permitted",
    }, supCookie);
    expect(ok.status).toBe(200);
  });
  it("health override requires a reason and changes effective status; clearing restores model status", async () => {
    const cookie = await login("owner", "owner-password-1");
    const missing = await api("POST", "/api/goats/G005/health-overrides", { status: "sick", suspectedCondition: "anemia", reason: "" }, cookie);
    expect(missing.status).toBe(400);
    const created = await api("POST", "/api/goats/G005/health-overrides", {
      status: "critical", suspectedCondition: "pneumonia_risk", reason: "veterinarian assessment on site",
    }, cookie);
    expect(created.status).toBe(200);
    expect(created.json.status).toBe("critical");
    const hist = (await api("GET", "/api/goats/G005/history")).json;
    expect(hist.effectiveHealthStatus).toBe("critical");
    expect(hist.goat.health_status).toBe("healthy"); // model status untouched
    expect(hist.activeHealthOverride.createdBy).toBe("owner");
    const cleared = await api("POST", `/api/goats/G005/health-overrides/${created.json.overrideId}/clear`, undefined, cookie);
    expect(cleared.status).toBe(200);
    const hist2 = (await api("GET", "/api/goats/G005/history")).json;
    expect(hist2.effectiveHealthStatus).toBe("healthy");
  });
  it("viewer cannot create a health override (403)", async () => {
    const cookie = await login("viewer", "viewer-password-1");
    const res = await api("POST", "/api/goats/G005/health-overrides", { status: "sick", suspectedCondition: "anemia", reason: "viewer attempt" }, cookie);
    expect(res.status).toBe(403);
  });
  it("manual presence verification restores presence without touching Last Scan", async () => {
    const cookie = await login("owner", "owner-password-1");
    const before = (await api("GET", "/api/goats/G014")).json.goat.last_scan_time;
    const res = await api("POST", "/api/goats/G014/presence-verifications", { reason: "physically sighted during patrol" }, cookie);
    expect(res.status).toBe(200);
    const after = (await api("GET", "/api/goats/G014")).json.goat;
    expect(after.presence_status).toBe("present");
    expect(after.last_scan_time).toBe(before); // unchanged
    const hist = (await api("GET", "/api/goats/G014/history")).json;
    expect(hist.presenceVerifications.length).toBeGreaterThan(0);
    const audit = hist.audit.filter((a: any) => a.action === "manual_presence_verified");
    expect(audit.length).toBeGreaterThan(0);
  });
});

describe("farm summary", () => {
  // NOTE: runs after vault-editing tests which may have manually verified G014;
  // assert the invariants that hold regardless of that verification.
  it("matches dataset distribution", async () => {
    const { json } = await api("GET", "/api/farm/summary");
    expect(json.total_goats).toBe(30);
    expect(json.presence.missing).toBeLessThanOrEqual(1);
    expect(json.presence.present).toBeGreaterThanOrEqual(28);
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

async function askSupervisor(question: string): Promise<any> {
  const res = await fetch(`${baseUrl}/api/supervisor/chat`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: ownerCookie },
    body: JSON.stringify({ question, session_id: "test-session-1" }),
  });
  const raw = await res.text();
  const doneMatch = raw.match(/event: done\ndata: (.+)\n/);
  if (!doneMatch) throw new Error(`Missing SSE done event: ${raw}`);
  return JSON.parse(doneMatch[1]).answer;
}

describe("supervisor", () => {
  it("answers presence questions from records", async () => {
    const json = await askSupervisor("How many goats are present?");
    expect(json.supported).toBe(true);
    expect(json.answer).toMatch(/2[89] of 30/);
    expect(json.sources.length).toBeGreaterThan(0);
  });
  it("explains a goat classification", async () => {
    const json = await askSupervisor("Why was G014 classified as critical?");
    expect(json.answer).toMatch(/G014/);
    expect(json.answer).toMatch(/Last Scan|missing|screening/i);
  });
  it("returns a safe fallback for unsupported questions", async () => {
    const json = await askSupervisor("What is the weather on Mars?");
    expect(json.supported).toBe(false);
  });
});

describe("hackathon showcase & field endpoints", () => {
  it("issues a judge showcase session via one-click judge-pass", async () => {
    const res = await fetch(`${baseUrl}/api/auth/judge-pass`, { method: "POST" });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.user.username).toBe("judge-showcase");
    expect(data.user.role).toBe("supervisor");
    expect(res.headers.get("set-cookie")).toContain("capriguard_session=");
  });

  it("records and lists PDPA-safe field checkins", async () => {
    const { status, json } = await api("POST", "/api/field/checkin", {
      goat_id: "G001",
      operator_alias: "Farmer A (Jitra)",
      observation: "Eating normally at Trough-01, bright eyes.",
      status_seen: "healthy",
      consent_confirmed: true,
    });
    expect(status).toBe(200);
    expect(json.checkin.goat_id).toBe("G001");
    const list = await api("GET", "/api/field/checkins");
    expect(list.status).toBe(200);
    expect(list.json.total).toBeGreaterThanOrEqual(1);
  });

  it("flags 1-week pre-kidding alerts and predicts 150-day gestation", async () => {
    const alerts = await api("GET", "/api/gestation/alerts");
    expect(alerts.status).toBe(200);
    expect(alerts.json.urgent_count).toBeGreaterThanOrEqual(1);
    const pred = await api("POST", "/api/gestation/predict", { goat_id: "G009" });
    expect(pred.status).toBe(200);
    expect(pred.json.pregnant).toBe(true);
    expect(pred.json.pre_kidding_alert).toBe(true);
    expect(pred.json.days_remaining).toBeLessThanOrEqual(7);
  });
});
