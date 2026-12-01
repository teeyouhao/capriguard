import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Db } from "../src/db.js";
import { DatasetClock } from "../src/clock.js";
import { EventBus } from "../src/events.js";
import { MiaEngine } from "../src/mia.js";
import { ScanOrchestrator } from "../src/orchestrator.js";
import { MockMLProvider } from "../src/providers.js";
import { validateDataset, validateMLResult } from "../src/validation.js";
import type { FarmDataset, MLInferenceResult } from "../src/types.js";

const DATASET_PATH = path.resolve(__dirname, "../data/capriguard_mock_data.json");

function loadRaw(): unknown {
  return JSON.parse(fs.readFileSync(DATASET_PATH, "utf-8"));
}

let raw: FarmDataset;

beforeEach(() => {
  raw = validateDataset(loadRaw()) as FarmDataset;
});

function freshDb(): Db {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "capriguard-"));
  const db = new Db(path.join(dir, "test.db"));
  db.seed(raw);
  return db;
}

function makeMia(db: Db, overdue = 8, missing = 12): MiaEngine {
  const clock = new DatasetClock(new Date(raw.metadata.generated_at));
  return new MiaEngine(db, clock, { overdueAfterHours: overdue, missingAfterHours: missing }, new EventBus());
}

function makeOrchestrator(db: Db, ml: MockMLProvider, lowConf = 0.55): ScanOrchestrator {
  const clock = new DatasetClock(new Date(raw.metadata.generated_at));
  return new ScanOrchestrator(db, clock, ml, new EventBus(), { lowConfidenceThreshold: lowConf });
}

describe("mock-data validation", () => {
  it("loads exactly 30 goats with unique tags", () => {
    expect(raw.goats.length).toBe(30);
    expect(new Set(raw.goats.map((g) => g.tag_id)).size).toBe(30);
  });
  it("has 180 scan events with confidence scores summing to ~1", () => {
    expect(raw.scan_events.length).toBe(180);
    for (const s of raw.scan_events) {
      if (s.confidence_scores) {
        const total = s.confidence_scores.healthy + s.confidence_scores.anemia + s.confidence_scores.orf + s.confidence_scores.pneumonia_risk;
        expect(Math.abs(total - 1)).toBeLessThanOrEqual(0.05);
      }
    }
  });
  it("rejects a scan referencing an unknown goat", () => {
    const bad = JSON.parse(JSON.stringify(loadRaw()));
    bad.scan_events[0].goat_id = "G999";
    expect(() => validateDataset(bad)).toThrow(/unknown goat/i);
  });
});

describe("confidence validation", () => {
  it("accepts a valid ML result", () => {
    expect(() =>
      validateMLResult({
        scan_id: "SCAN-X",
        predicted_condition: "anemia",
        confidence_scores: { healthy: 0.08, anemia: 0.82, orf: 0.07, pneumonia_risk: 0.03 },
        famacha_score: 4,
        image_quality_score: 0.91,
        requires_review: true,
        model_version: "capriguard-v1",
      })
    ).not.toThrow();
  });
  it("rejects scores that do not total ~1", () => {
    expect(() =>
      validateMLResult({
        scan_id: "SCAN-X",
        predicted_condition: "anemia",
        confidence_scores: { healthy: 0.5, anemia: 0.5, orf: 0.5, pneumonia_risk: 0.5 },
        famacha_score: 4,
        image_quality_score: 0.91,
        requires_review: true,
        model_version: "capriguard-v1",
      })
    ).toThrow(/sum/i);
  });
  it("rejects scores outside 0-1", () => {
    expect(() =>
      validateMLResult({
        scan_id: "SCAN-X",
        predicted_condition: "anemia",
        confidence_scores: { healthy: 1.5, anemia: -0.2, orf: -0.2, pneumonia_risk: -0.1 },
        famacha_score: 4,
        image_quality_score: 0.91,
        requires_review: true,
        model_version: "capriguard-v1",
      })
    ).toThrow();
  });
});

describe("MIA engine", () => {
  it("keeps dataset presence distribution at generated time", () => {
    const db = freshDb();
    makeMia(db).evaluateAll();
    const goats = db.listGoats();
    const present = goats.filter((g) => g.presence_status === "present").length;
    const overdue = goats.filter((g) => g.presence_status === "overdue").length;
    const missing = goats.filter((g) => g.presence_status === "missing").length;
    expect([present, overdue, missing]).toEqual([28, 1, 1]);
  });

  it("moves overdue to missing past 12 hours", () => {
    const db = freshDb();
    const clock = new DatasetClock(new Date(Date.parse(raw.metadata.generated_at) + 4 * 3_600_000));
    const bus = new EventBus();
    const mia = new MiaEngine(db, clock, { overdueAfterHours: 8, missingAfterHours: 12 }, bus);
    mia.evaluateAll();
    const g008 = db.getGoat("G008"); // last scan 02:30, generated_at 12:00 -> 9.5h
    expect(g008?.presence_status).toBe("missing");
  });

  it("does not create MIA alerts when reader is offline", () => {
    const db = freshDb();
    db.setReaderStatus("offline");
    const before = db.listAlerts().filter((a) => a.alert_type === "MIA").length;
    makeMia(db).evaluateAll();
    const after = db.listAlerts().filter((a) => a.alert_type === "MIA").length;
    expect(after).toBe(before);
    // And statuses are frozen
    expect(db.getGoat("G014")?.presence_status).toBe("missing");
    expect(db.getGoat("G001")?.presence_status).toBe("present");
  });

  it("prevents duplicate active alerts", () => {
    const db = freshDb();
    const clock = new DatasetClock(new Date(Date.parse(raw.metadata.generated_at) + 14 * 3_600_000));
    const mia = new MiaEngine(db, clock, { overdueAfterHours: 8, missingAfterHours: 12 }, new EventBus());
    mia.evaluateAll();
    mia.evaluateAll();
    mia.evaluateAll();
    // At +14h every goat's last scan is >12h old, so all 30 are missing and
    // each has exactly ONE active MIA alert (duplicates prevented).
    const miaAlerts = db.listAlerts().filter((a) => a.alert_type === "MIA" && !a.resolved);
    expect(miaAlerts.length).toBe(30);
    expect(new Set(miaAlerts.map((a) => a.goat_id)).size).toBe(30);
  });
});

describe("scan orchestrator", () => {
  function defaultML(goatId: string): MLInferenceResult {
    const db = freshDb();
    const p = db.listPredictionsForGoat(goatId, 1)[0];
    return {
      scan_id: "SCAN-1",
      predicted_condition: p?.predicted_condition ?? "none",
      confidence_scores: p?.confidence_scores ?? { healthy: 0.9, anemia: 0.05, orf: 0.03, pneumonia_risk: 0.02 },
      famacha_score: p?.famacha_score ?? 1,
      image_quality_score: p?.image_quality_score ?? 0.9,
      requires_review: p?.requires_review ?? false,
      model_version: "capriguard-v1",
    };
  }

  it("processes a valid RFID scan end-to-end (completed)", async () => {
    const db = freshDb();
    const ml = new MockMLProvider((g) => [defaultML(g)]);
    const orch = makeOrchestrator(db, ml);
    const result = await orch.process({
      tag_id: "RFID-0014",
      time_scan: "2026-11-30T12:00:00Z",
      rfid_reader_id: "TROUGH-01",
      location: "feeding_zone",
      temperature_c: 39.0,
      temperature_quality: "valid",
    });
    expect("error" in result).toBe(false);
    const scan = result as Exclude<typeof result, { error: string }>;
    expect(scan.scan_status).toBe("completed");
    expect(scan.presence_status).toBe("present");
    // MIA alert for G014 should auto-resolve
    const miaAlerts = db.listAlerts().filter((a) => a.goat_id === "G014" && a.alert_type === "MIA" && !a.resolved);
    expect(miaAlerts.length).toBe(0);
    // Proof-of-Life appended
    expect(db.listProofOfLife("G014", 1)[0].scan_id).toBe(scan.scan_id);
  });

  it("creates a partial scan on invalid temperature without changing health", async () => {
    const db = freshDb();
    const before = db.getGoat("G001")!.health_status;
    const orch = makeOrchestrator(db, new MockMLProvider(() => []));
    const result = await orch.process({
      tag_id: "RFID-0001",
      time_scan: "2026-11-30T12:00:00Z",
      rfid_reader_id: "TROUGH-01",
      location: "feeding_zone",
      temperature_c: null,
      temperature_quality: "invalid",
    });
    const scan = result as Exclude<typeof result, { error: string }>;
    expect(scan.scan_status).toBe("partial");
    expect(db.getGoat("G001")!.health_status).toBe(before);
    const actions = db.listActions().filter((a) => a.goat_id === "G001");
    expect(actions.length).toBeGreaterThan(0);
  });

  it("handles ML provider failure safely", async () => {
    const db = freshDb();
    const failing = new MockMLProvider(() => {
      throw new Error("boom");
    });
    const orch = makeOrchestrator(db, failing);
    const result = await orch.process({
      tag_id: "RFID-0001",
      time_scan: "2026-11-30T12:00:00Z",
      rfid_reader_id: "TROUGH-01",
      location: "feeding_zone",
      temperature_c: 39.0,
      temperature_quality: "valid",
    });
    const scan = result as Exclude<typeof result, { error: string }>;
    expect(scan.scan_status).toBe("failed");
    expect(scan.requires_review).toBe(true);
  });

  it("retains previous status on low-confidence predictions", async () => {
    const db = freshDb();
    const sickBefore = db.getGoat("G006")!;
    expect(sickBefore.health_status).toBe("sick");
    const orch = makeOrchestrator(db, new MockMLProvider(() => [{
      scan_id: "SCAN-1",
      predicted_condition: "anemia",
      confidence_scores: { healthy: 0.3, anemia: 0.25, orf: 0.25, pneumonia_risk: 0.2 },
      famacha_score: 2,
      image_quality_score: 0.9,
      requires_review: false,
      model_version: "capriguard-v1",
    }]), 0.55);
    const result = await orch.process({
      tag_id: "RFID-0006",
      time_scan: "2026-11-30T12:00:00Z",
      rfid_reader_id: "TROUGH-01",
      location: "feeding_zone",
      temperature_c: 39.0,
      temperature_quality: "valid",
    });
    const scan = result as Exclude<typeof result, { error: string }>;
    expect(scan.scan_status).toBe("completed");
    expect(scan.requires_review).toBe(true);
    // Health not overwritten
    expect(db.getGoat("G006")!.health_status).toBe("sick");
    expect(db.getGoat("G006")!.suspected_condition).toBe("anemia");
  });

  it("rejects unknown tags", async () => {
    const db = freshDb();
    const orch = makeOrchestrator(db, new MockMLProvider(() => []));
    const result = await orch.process({
      tag_id: "RFID-9999",
      time_scan: "2026-11-30T12:00:00Z",
      rfid_reader_id: "TROUGH-01",
      location: "feeding_zone",
      temperature_c: 39.0,
      temperature_quality: "valid",
    });
    expect("error" in result).toBe(true);
  });
});
