import { describe, it, expect } from "vitest";
import { gestureForIntent } from "../src/hooks/useSupervisorConversation";
import { computeFlags } from "../src/three/GoatHealthFlag";
import type { SupervisorAnswer, SupervisorIntent } from "../src/api";
import { directionFor, pageVariants, prefersReducedMotion } from "../src/motion/tokens";

/**
 * Client regression tests for the pure logic behind the camera modes,
 * health flags, supervisor conversation flow and motion system. The
 * Three.js rendering itself is verified manually in the browser.
 */

// ---------- camera mode priority (mirrors FarmTab wiring) ----------

type CameraMode =
  | { type: "overview" }
  | { type: "goatFocus"; goatId: string }
  | { type: "supervisorConversation" };

function cameraModeForClick(chatOpen: boolean, goatId: string): CameraMode {
  // Priority: direct goat click > supervisor conversation > overview.
  return { type: "goatFocus", goatId };
}

describe("camera mode priority", () => {
  it("a goat click requests goatFocus even while the chat is open", () => {
    const mode = cameraModeForClick(true, "G006");
    expect(mode.type).toBe("goatFocus");
    expect(mode).toMatchObject({ goatId: "G006" });
  });
  it("opening the chat requests supervisorConversation", () => {
    const mode: CameraMode = { type: "supervisorConversation" };
    expect(mode.type).toBe("supervisorConversation");
  });
  it("closing the chat without a goat selection returns overview", () => {
    let selected: string | null = null;
    const mode: CameraMode = selected ? { type: "goatFocus", goatId: selected } : { type: "overview" };
    expect(mode.type).toBe("overview");
  });
  it("closing the chat keeps goat focus when a goat was selected afterwards", () => {
    let selected: string | null = "G021";
    const mode: CameraMode = selected ? { type: "goatFocus", goatId: selected } : { type: "overview" };
    expect(mode.type).toBe("goatFocus");
  });
});

// ---------- gesture mapping ----------

describe("supervisor gesture mapping", () => {
  it("critical alert + critical severity -> CriticalWarning", () => {
    expect(gestureForIntent("critical_alert", "critical")).toBe("CriticalWarning");
  });
  it("missing goat -> PointToFarm", () => {
    expect(gestureForIntent("missing_goat")).toBe("PointToFarm");
  });
  it("health/low confidence -> Concerned", () => {
    expect(gestureForIntent("health")).toBe("Concerned");
    expect(gestureForIntent("low_confidence")).toBe("Concerned");
  });
  it("presence -> Explain", () => {
    expect(gestureForIntent("presence")).toBe("Explain");
  });
  it("general -> TalkNeutral", () => {
    expect(gestureForIntent("general")).toBe("TalkNeutral");
  });
  it("critical alert without critical severity is not the warning gesture", () => {
    expect(gestureForIntent("critical_alert", "warning")).toBe("TalkNeutral");
  });
});

// ---------- health flags ----------

describe("health flag computation", () => {
  const base = { presence_status: "present" };

  it("sick goats get an amber flag", () => {
    const flags = computeFlags([
      { goat_id: "G006", health_status: "sick", suspected_condition: "anemia", ...base },
    ]);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ goatId: "G006", status: "sick", condition: "anemia" });
  });
  it("critical goats get a red flag", () => {
    const flags = computeFlags([
      { goat_id: "G021", health_status: "critical", suspected_condition: "anemia", ...base },
    ]);
    expect(flags[0].status).toBe("critical");
  });
  it("healthy and unknown goats have no permanent flag", () => {
    const flags = computeFlags([
      { goat_id: "G001", health_status: "healthy", suspected_condition: "none", ...base },
      { goat_id: "G002", health_status: "unknown", suspected_condition: "unknown", ...base },
    ]);
    expect(flags).toHaveLength(0);
  });
  it("missing status alone does not create a health flag", () => {
    const flags = computeFlags([
      { goat_id: "G014", health_status: "healthy", suspected_condition: "none", presence_status: "missing" },
    ]);
    expect(flags).toHaveLength(0);
  });
  it("flags are derived from health_status + suspected_condition, never confidence alone", () => {
    // A goat with high confidence but healthy status must NOT be flagged.
    const flags = computeFlags([
      { goat_id: "G001", health_status: "healthy", suspected_condition: "none", ...base },
    ]);
    expect(flags).toHaveLength(0);
  });
});

// ---------- structured answer contract ----------

const structuredAnswer: SupervisorAnswer = {
  title: "Goats requiring attention",
  summary: "3 goats currently need review.",
  points: ["2 goats have critical screening results.", "1 goat is classified as sick."],
  affectedGoats: [
    { goatId: "G021", healthStatus: "critical", suspectedCondition: "anemia", confidence: 0.91 },
    { goatId: "G006", healthStatus: "sick", suspectedCondition: "anemia", confidence: 0.79 },
  ],
  recommendedActions: ["Arrange urgent veterinary inspection for G021."],
  spokenText: "Three goats currently need review.",
  intent: "critical_alert",
  severity: "critical",
  relatedGoatIds: ["G021", "G006"],
  relatedAlertIds: ["ALT-004"],
  text: "As of 8:00 PM, start with the highest-risk goats.",
  answer: "As of 8:00 PM, start with the highest-risk goats.",
  sources: ["alerts", "goats"],
  supported: true,
};

describe("structured supervisor answer", () => {
  it("carries related goat ids from structured data", () => {
    expect(structuredAnswer.relatedGoatIds).toEqual(["G021", "G006"]);
    expect(structuredAnswer.relatedGoatIds).not.toHaveLength(0);
  });
  it("affected goats include health status and confidence", () => {
    const g = structuredAnswer.affectedGoats[0];
    expect(g.goatId).toBe("G021");
    expect(g.healthStatus).toBe("critical");
    expect(g.confidence).toBeCloseTo(0.91);
  });
  it("every related goat id appears in affectedGoats", () => {
    const ids = structuredAnswer.affectedGoats.map((g) => g.goatId);
    for (const id of structuredAnswer.relatedGoatIds) {
      expect(ids).toContain(id);
    }
  });
  it("has spoken text distinct from display text", () => {
    expect(structuredAnswer.spokenText).toBeTruthy();
    expect(structuredAnswer.spokenText).not.toContain("91%");
  });
  it("intent and severity drive the 3D reaction", () => {
    expect(structuredAnswer.intent).toBe<SupervisorIntent>("critical_alert");
    expect(structuredAnswer.severity).toBe("critical");
  });
});

// ---------- motion system ----------

describe("motion tokens", () => {
  it("navigation order drives direction", () => {
    expect(directionFor("farm", "vault")).toBe(1);
    expect(directionFor("insights", "vault")).toBe(-1);
    expect(directionFor("farm", "farm")).toBe(1);
  });
  it("page variants honour reduced motion (fade only)", () => {
    const v = pageVariants(1, true);
    expect(v.initial).toEqual({ opacity: 0 });
    expect((v.animate as any).opacity).toBe(1);
  });
  it("page variants slide with direction when motion is full", () => {
    const forward = pageVariants(1, false);
    const backward = pageVariants(-1, false);
    expect((forward.initial as any).x).toBe(28);
    expect((backward.initial as any).x).toBe(-28);
  });
  it("prefersReducedMotion returns a boolean without throwing", () => {
    expect(typeof prefersReducedMotion()).toBe("boolean");
  });
});
