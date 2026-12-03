import { z } from "zod";
import type { FarmDataset } from "./types.js";

const iso = z.string().datetime({ offset: true });

export const confidenceScoresSchema = z.object({
  healthy: z.number().min(0).max(1),
  anemia: z.number().min(0).max(1),
  orf: z.number().min(0).max(1),
  pneumonia_risk: z.number().min(0).max(1),
});

export const goatSchema = z.object({
  goat_id: z.string().min(1),
  tag_id: z.string().min(1),
  name: z.string().min(1),
  breed: z.string().min(1),
  sex: z.enum(["Female", "Male", "female", "male"]).or(z.string()),
  age_months: z.number().int().nonnegative(),
  owner_id: z.string().min(1),
  registration_time: iso,
  active: z.boolean(),
  restriction: z
    .enum(["active", "sold", "transferred", "isolated", "under_treatment"])
    .optional(),
  last_scan_time: iso.nullable(),
  presence_status: z.enum(["present", "overdue", "missing"]),
  health_status: z.enum(["healthy", "sick", "critical", "unknown"]),
  suspected_condition: z.enum(["none", "anemia", "orf", "pneumonia_risk", "unknown"]),
  pregnant: z.boolean().optional(),
  days_pregnant: z.number().int().min(0).max(180).optional(),
});

export const scanEventSchema = z.object({
  scan_id: z.string().min(1),
  goat_id: z.string().min(1),
  tag_id: z.string().min(1),
  time_scan: iso,
  rfid_reader_id: z.string().min(1),
  location: z.string().min(1),
  rfid_detected: z.boolean(),
  temperature_c: z.number().nullable(),
  temperature_quality: z.enum(["valid", "invalid", "missing"]),
  image_quality_score: z.number().min(0).max(1).nullable(),
  scan_status: z.enum(["completed", "partial", "failed"]),
  presence_status: z.enum(["present", "overdue", "missing"]),
  health_status: z.enum(["healthy", "sick", "critical", "unknown"]),
  suspected_condition: z.enum(["none", "anemia", "orf", "pneumonia_risk", "unknown"]),
  confidence_scores: confidenceScoresSchema.nullable(),
  famacha_score: z.number().int().min(1).max(5).nullable(),
  model_version: z.string().nullable(),
  requires_review: z.boolean(),
});

export const alertSchema = z.object({
  alert_id: z.string().min(1),
  goat_id: z.string().nullable(),
  alert_type: z.string().min(1),
  severity: z.enum(["info", "warning", "critical", "high", "medium", "low"]),
  created_at: iso,
  message: z.string().min(1),
  recommended_action: z.string().min(1),
  acknowledged: z.boolean(),
  resolved: z.boolean(),
});

export const actionItemSchema = z.object({
  action_id: z.string().min(1),
  goat_id: z.string().nullable(),
  alert_id: z.string().nullable(),
  priority: z.enum(["low", "medium", "high"]),
  action: z.string().min(1),
  assigned_to: z.string(),
  status: z.enum(["pending", "in_progress", "completed"]),
  created_at: iso,
  completed_at: iso.nullable(),
  notes: z.string(),
});

export const proofOfLifeSchema = z.object({
  record_id: z.string().min(1),
  goat_id: z.string().min(1),
  tag_id: z.string().min(1),
  owner_id: z.string().min(1),
  scan_id: z.string().min(1),
  timestamp: iso,
  reader_id: z.string().min(1),
  previous_hash: z.string().nullable(),
  record_hash: z.string().min(1),
});

export const farmDatasetSchema = z.object({
  metadata: z.object({
    dataset_name: z.string().min(1),
    version: z.string().min(1),
    generated_at: iso,
    synthetic_data: z.boolean(),
  }),
  farm_summary: z.any().optional(),
  goats: z.array(goatSchema),
  scan_events: z.array(scanEventSchema),
  health_predictions: z.array(z.any()).default([]),
  alerts: z.array(alertSchema),
  action_items: z.array(actionItemSchema),
  proof_of_life_logs: z.array(proofOfLifeSchema),
});

export function validateDataset(raw: unknown): FarmDataset {
  const parsed = farmDatasetSchema.parse(raw);
  // The dataset uses "high" as a severity value; normalize it to "critical"
  // for the internal three-level severity scale.
  for (const a of parsed.alerts) {
    if (a.severity === "high") a.severity = "critical";
    if ((a as { alert_type?: string }).alert_type) {
      (a as { alert_type: string }).alert_type = (a as { alert_type: string }).alert_type.toLowerCase();
    }
  }
  // Referential integrity: every scan/alert/action/POL must point at a known goat.
  const ids = new Set(parsed.goats.map((g) => g.goat_id));
  for (const s of parsed.scan_events) {
    if (!ids.has(s.goat_id)) throw new Error(`Scan ${s.scan_id} references unknown goat ${s.goat_id}`);
    if (s.confidence_scores) {
      const total =
        s.confidence_scores.healthy +
        s.confidence_scores.anemia +
        s.confidence_scores.orf +
        s.confidence_scores.pneumonia_risk;
      if (Math.abs(total - 1) > 0.05) {
        throw new Error(`Scan ${s.scan_id} confidence scores sum to ${total}, expected ~1.0`);
      }
    }
  }
  for (const a of parsed.alerts) {
    if (a.goat_id && !ids.has(a.goat_id)) throw new Error(`Alert ${a.alert_id} references unknown goat ${a.goat_id}`);
  }
  for (const a of parsed.action_items) {
    if (a.goat_id && !ids.has(a.goat_id)) throw new Error(`Action ${a.action_id} references unknown goat ${a.goat_id}`);
  }
  for (const p of parsed.proof_of_life_logs) {
    if (!ids.has(p.goat_id)) throw new Error(`POL ${p.record_id} references unknown goat ${p.goat_id}`);
  }
  return parsed as unknown as FarmDataset;
}

/** Validate a future ML inference result; throws on malformed responses. */
export function validateMLResult(raw: unknown): void {
  const r = z
    .object({
      scan_id: z.string().min(1),
      predicted_condition: z.enum(["none", "anemia", "orf", "pneumonia_risk", "unknown", "healthy"]),
      confidence_scores: confidenceScoresSchema,
      famacha_score: z.number().int().min(1).max(5).nullable(),
      image_quality_score: z.number().min(0).max(1).nullable(),
      requires_review: z.boolean(),
      model_version: z.string().min(1),
    })
    .parse(raw);
  const total =
    r.confidence_scores.healthy +
    r.confidence_scores.anemia +
    r.confidence_scores.orf +
    r.confidence_scores.pneumonia_risk;
  if (Math.abs(total - 1) > 0.05) {
    throw new Error(`ML confidence scores sum to ${total}, expected ~1.0`);
  }
}
