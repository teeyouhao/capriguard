import crypto from "node:crypto";
import type {
  FarmContext,
  MLInferenceInput,
  MLInferenceResult,
  MLProvider,
  RawScanInput,
  ScanSource,
  SupervisorAnswer,
  SupervisorProvider,
} from "./types.js";
import { validateMLResult } from "./validation.js";

/**
 * MockMLProvider: returns predictions derived from the goat's recent mock
 * history so the prototype behaves like the real ML service will.
 */
export class MockMLProvider implements MLProvider {
  constructor(private getHistory: (goatId: string) => MLInferenceResult[]) {}

  async predict(input: MLInferenceInput): Promise<MLInferenceResult> {
    const history = this.getHistory(input.goat_id);
    if (history.length > 0) {
      return history[0];
    }
    const result: MLInferenceResult = {
      scan_id: input.scan_id,
      predicted_condition: "none",
      confidence_scores: { healthy: 0.9, anemia: 0.05, orf: 0.03, pneumonia_risk: 0.02 },
      famacha_score: 1,
      image_quality_score: 0.9,
      requires_review: false,
      model_version: "capriguard-v1",
    };
    validateMLResult(result);
    return result;
  }
}

/**
 * HttpMLProvider: prepared for Hanz's real inference API; not active by
 * default (ML_PROVIDER=http activates it).
 */
export class HttpMLProvider implements MLProvider {
  constructor(private url: string, private apiKey: string) {}

  async predict(input: MLInferenceInput): Promise<MLInferenceResult> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
      },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(`ML API returned ${res.status}`);
    const json = await res.json();
    validateMLResult(json);
    return json as MLInferenceResult;
  }
}

/** MockScanSource: produces synthetic RFID-triggered scans for testing/demo. */
export class MockScanSource implements ScanSource {
  constructor(private tagProvider: () => string) {}

  async receiveScan(): Promise<RawScanInput> {
    return {
      tag_id: this.tagProvider(),
      time_scan: new Date().toISOString(),
      rfid_reader_id: "TROUGH-01",
      location: "feeding_zone",
      temperature_c: 38.9,
      temperature_quality: "valid",
    };
  }
}

/**
 * RuleBasedSupervisorProvider: deterministic Q&A over database records.
 * Uses screening (not diagnostic) language and never invents data.
 */
