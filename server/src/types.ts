/** Shared domain types for CapriGuard. Kept framework-agnostic. */

export type PresenceStatus = "present" | "overdue" | "missing";
export type HealthStatus = "healthy" | "sick" | "critical" | "unknown";
export type SuspectedCondition = "none" | "anemia" | "orf" | "pneumonia_risk" | "unknown";
export type ScanStatus = "completed" | "partial" | "failed";
export type TemperatureQuality = "valid" | "invalid" | "missing";
export type AlertType =
  | "MIA"
  | "overdue"
  | "abnormal_temperature"
  | "anemia_risk"
  | "orf_risk"
  | "pneumonia_risk"
  | "low_confidence"
  | "invalid_temperature"
  | "camera_failure"
  | "scan_failure"
  | "rfid_reader_offline"
  | "scanning_station_offline"
  | "incomplete_scan";
export type Severity = "info" | "warning" | "critical";
export type GoatRestriction = "active" | "sold" | "transferred" | "isolated" | "under_treatment";

export interface ConfidenceScores {
  healthy: number;
  anemia: number;
  orf: number;
  pneumonia_risk: number;
}

export interface Goat {
  goat_id: string;
  tag_id: string;
  name: string;
  breed: string;
  sex: string;
  age_months: number;
  owner_id: string;
  registration_time: string;
  active: boolean;
  restriction?: GoatRestriction;
  last_scan_time: string | null;
  presence_status: PresenceStatus;
  health_status: HealthStatus;
  suspected_condition: SuspectedCondition;
  pregnant?: boolean;
  days_pregnant?: number;
}

export interface ScanEvent {
  scan_id: string;
  goat_id: string;
  tag_id: string;
  time_scan: string;
  rfid_reader_id: string;
  location: string;
  rfid_detected: boolean;
  temperature_c: number | null;
  temperature_quality: TemperatureQuality;
  image_quality_score: number | null;
  scan_status: ScanStatus;
  presence_status: PresenceStatus;
  health_status: HealthStatus;
  suspected_condition: SuspectedCondition;
  confidence_scores: ConfidenceScores | null;
  famacha_score: number | null;
  model_version: string | null;
  requires_review: boolean;
}

export interface HealthPrediction {
  prediction_id: string;
  scan_id: string;
  goat_id: string;
  predicted_condition: SuspectedCondition;
  confidence_scores: ConfidenceScores;
  famacha_score: number | null;
  image_quality_score: number | null;
  requires_review: boolean;
  model_version: string;
  created_at: string;
}

export interface Alert {
  alert_id: string;
  goat_id: string | null;
  alert_type: AlertType;
  severity: Severity;
  created_at: string;
  message: string;
  reason?: string;
  recommended_action: string;
  acknowledged: boolean;
  resolved: boolean;
  resolved_at?: string | null;
}

export interface ActionItem {
  action_id: string;
  goat_id: string | null;
  alert_id: string | null;
  priority: "low" | "medium" | "high";
  action: string;
  assigned_to: string;
  status: "pending" | "in_progress" | "completed";
  created_at: string;
  completed_at: string | null;
  notes: string;
}

export interface ProofOfLifeRecord {
  record_id: string;
  goat_id: string;
  tag_id: string;
  owner_id: string;
  scan_id: string;
  timestamp: string;
  reader_id: string;
  previous_hash: string | null;
  record_hash: string;
}

export interface FarmSummary {
  generated_at: string;
  total_goats: number;
  active_goats: number;
  presence: { present: number; overdue: number; missing: number };
  health: { healthy: number; sick: number; critical: number };
  suspected_conditions: Record<string, number>;
  open_alerts: number;
  pending_actions: number;
  rfid_reader_status: "online" | "offline";
}

export interface FarmDataset {
  metadata: {
    dataset_name: string;
    version: string;
    generated_at: string;
    synthetic_data: boolean;
  };
  farm_summary?: FarmSummary;
  goats: Goat[];
  scan_events: ScanEvent[];
  health_predictions: HealthPrediction[];
  alerts: Alert[];
  action_items: ActionItem[];
  proof_of_life_logs: ProofOfLifeRecord[];
}

/* ---- Provider contracts (future integration points) ---- */

export interface MLInferenceInput {
  scan_id: string;
  goat_id: string;
  tag_id: string;
  timestamp: string;
  temperature_c: number | null;
  /** Temporary camera payload reference; never persisted by the prototype. */
  camera_payload?: unknown;
}

export interface MLInferenceResult {
  scan_id: string;
  predicted_condition: SuspectedCondition;
  confidence_scores: ConfidenceScores;
  famacha_score: number | null;
  image_quality_score: number | null;
  requires_review: boolean;
  model_version: string;
}

export interface MLProvider {
  predict(input: MLInferenceInput): Promise<MLInferenceResult>;
}

export interface RawScanInput {
  tag_id: string;
  time_scan: string;
  rfid_reader_id: string;
  location: string;
  temperature_c: number | null;
  temperature_quality: TemperatureQuality;
  /** Temporary camera payload or reference; not stored in the prototype DB. */
  camera_payload?: unknown;
}

export interface ScanSource {
  receiveScan(): Promise<RawScanInput>;
}

export interface FarmContext {
  summary: FarmSummary;
  goats: Goat[];
  alerts: Alert[];
  actions: ActionItem[];
  /** Latest screening confidence per goat (0..1), from stored predictions. */
  confidences?: Record<string, number | undefined>;
}

export type SupervisorIntent =
  | "general"
  | "presence"
  | "health"
  | "critical_alert"
  | "missing_goat"
  | "low_confidence";

export interface AffectedGoat {
  goatId: string;
  healthStatus: "healthy" | "sick" | "critical";
  suspectedCondition: string;
  confidence?: number;
}

export interface SupervisorAnswer {
  title?: string;
  /** One-paragraph overview shown under the title. */
  summary: string;
  /** Short bullet points (facts, counts, observations). */
  points: string[];
  affectedGoats: AffectedGoat[];
  recommendedActions: string[];
  /** Text used for audio (numbers expanded, tidy phrasing). */
  spokenText: string;
  intent: SupervisorIntent;
  severity?: "normal" | "warning" | "critical";
  relatedGoatIds: string[];
  relatedAlertIds: string[];
  /** Full flat text (back-compat: transcript + legacy panel). */
  text: string;
  answer: string;
  sources: string[];
  supported: boolean;
  /** Optional explainable reasoning steps shown in the UI. */
  reasoningTrace?: string[];
  /** Model identifier that produced this answer (e.g. "ilmu-glm-5.3-flash"). */
  modelUsed?: string;
}

export interface SupervisorOptions {
  lang?: "en" | "ms" | "zh";
}

export interface SupervisorProvider {
  answer(question: string, context: FarmContext, opts?: SupervisorOptions): Promise<SupervisorAnswer>;
}
