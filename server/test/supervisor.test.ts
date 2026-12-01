import { describe, it, expect } from "vitest";
import { RuleBasedSupervisorProvider, toSpoken } from "../src/supervisor.js";
import type { FarmContext } from "../src/types.js";

const ctx: FarmContext = {
  summary: {
    generated_at: "2026-11-30T12:00:00Z",
    total_goats: 3,
    active_goats: 3,
    presence: { present: 1, overdue: 1, missing: 1 },
    health: { healthy: 1, sick: 1, critical: 1 },
    suspected_conditions: { none: 1, anemia: 2 },
    open_alerts: 2,
    pending_actions: 1,
    rfid_reader_status: "online",
  },
  goats: [
    { goat_id: "G021", tag_id: "RFID-0021", name: "Goat 21", breed: "Jamnapari", sex: "Male", age_months: 48, owner_id: "O", registration_time: "2026-11-20T08:00:00Z", active: true, last_scan_time: "2026-11-30T09:48:00Z", presence_status: "present", health_status: "critical", suspected_condition: "anemia" },
    { goat_id: "G006", tag_id: "RFID-0006", name: "Goat 06", breed: "Boer Mix", sex: "Female", age_months: 17, owner_id: "O", registration_time: "2026-11-20T08:00:00Z", active: true, last_scan_time: "2026-11-30T10:03:00Z", presence_status: "present", health_status: "sick", suspected_condition: "anemia" },
    { goat_id: "G014", tag_id: "RFID-0014", name: "Goat 14", breed: "Katjang Mix", sex: "Female", age_months: 36, owner_id: "O", registration_time: "2026-11-20T08:00:00Z", active: true, last_scan_time: "2026-11-29T22:00:00Z", presence_status: "missing", health_status: "healthy", suspected_condition: "none" },
  ],
  alerts: [
    { alert_id: "ALT-004", goat_id: "G021", alert_type: "anemia_risk", severity: "critical", created_at: "2026-11-30T12:00:00Z", message: "Anemia screening confidence is 91% for G021.", recommended_action: "Arrange urgent veterinary inspection.", acknowledged: false, resolved: false },
    { alert_id: "ALT-001", goat_id: "G014", alert_type: "MIA", severity: "critical", created_at: "2026-11-30T12:00:00Z", message: "G014 has not completed a scan for 12 hours.", recommended_action: "Inspect the enclosure.", acknowledged: false, resolved: false },
  ],
  actions: [],
  confidences: { G021: 0.91, G006: 0.79 },
};

const provider = new RuleBasedSupervisorProvider();

describe("structured supervisor answers", () => {
  it("attention question returns title/summary/points/affectedGoats with confidence", async () => {
    const a = await provider.answer("Which goats require attention?", ctx);
    expect(a.title).toBeTruthy();
    expect(a.summary).toBeTruthy();
    expect(a.points.length).toBeGreaterThan(0);
    expect(a.affectedGoats.length).toBe(3);
    const g021 = a.affectedGoats.find((g) => g.goatId === "G021");
    expect(g021?.healthStatus).toBe("critical");
    expect(g021?.confidence).toBeCloseTo(0.91);
    expect(a.intent).toBe("critical_alert");
    expect(a.severity).toBe("critical");
  });

  it("relatedGoatIds come from structured data and match affectedGoats", async () => {
    const a = await provider.answer("Which goats require attention?", ctx);
    const ids = a.affectedGoats.map((g) => g.goatId);
    expect(a.relatedGoatIds).toEqual(ids);
  });

  it("spokenText expands numbers and percentages", async () => {
    const a = await provider.answer("Show all critical alerts.", ctx);
    expect(a.spokenText).not.toMatch(/\d+%/);
    expect(a.spokenText.toLowerCase()).toContain("percent");
  });

  it("missing-goat question flags MIA context and includes the missing goat", async () => {
    const a = await provider.answer("Which goats have not scanned recently?", ctx);
    expect(a.intent).toBe("missing_goat");
    expect(a.relatedGoatIds).toContain("G014");
    expect(a.severity).toBe("critical");
  });

  it("specific goat question returns that goat with screening language", async () => {
    const a = await provider.answer("Why was G021 classified as critical?", ctx);
    expect(a.relatedGoatIds).toEqual(["G021"]);
    expect(a.text).toMatch(/screening result, not a diagnosis/i);
  });

  it("unsupported question returns a safe fallback with no invented goats", async () => {
    const a = await provider.answer("What is the weather on Mars?", ctx);
    expect(a.supported).toBe(false);
    expect(a.affectedGoats).toHaveLength(0);
    expect(a.relatedGoatIds).toHaveLength(0);
  });

  it("unknown goat id returns a safe answer, not a crash", async () => {
    const a = await provider.answer("Why was G999 classified as critical?", ctx);
    expect(a.text).toMatch(/no record/i);
    expect(a.affectedGoats).toHaveLength(0);
  });
});

describe("toSpoken", () => {
  it("expands percentages and goat ids", () => {
    expect(toSpoken("G021 confidence is 91%.")).toBe("G0 21 confidence is 91 percent.");
    expect(toSpoken("39.2°C")).toBe("39.2 degrees");
    expect(toSpoken("2h 30m ago")).toBe("2 hours 30 minutes ago");
  });
});
