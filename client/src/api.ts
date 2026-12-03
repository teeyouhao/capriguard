/** Client-side domain types (mirror server/src/types.ts). */

export type PresenceStatus = "present" | "overdue" | "missing";
export type HealthStatus = "healthy" | "sick" | "critical" | "unknown";
export type SuspectedCondition = "none" | "anemia" | "orf" | "pneumonia_risk" | "unknown";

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
  restriction?: string;
  version?: number;
  last_scan_time: string | null;
  presence_status: PresenceStatus;
  health_status: HealthStatus;
  suspected_condition: SuspectedCondition;
  pregnant?: boolean;
  days_pregnant?: number;
}

export interface GestationPredictionResult {
  goat_id: string;
  pregnant: boolean;
  days_pregnant: number;
  gestation_total_days: number;
  days_remaining: number;
  expected_due_date: string;
  trimester: 1 | 2 | 3;
  pre_kidding_alert: boolean;
  kidding_window_status: "not_pregnant" | "monitoring" | "pre_kidding_7d" | "overdue_kidding";
  summary: string;
  checklist: string[];
  model_version: string;
  disclaimer: string;
}

export interface GestationAlert {
  goat_id: string;
  name: string;
  breed: string;
  days_pregnant: number;
  days_remaining: number;
  expected_due_date: string;
  pre_kidding_alert: boolean;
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
  temperature_quality: string;
  image_quality_score: number | null;
  scan_status: "completed" | "partial" | "failed";
  presence_status: PresenceStatus;
  health_status: HealthStatus;
  suspected_condition: SuspectedCondition;
  confidence_scores: ConfidenceScores | null;
  famacha_score: number | null;
  model_version: string | null;
  requires_review: boolean;
}

export interface Alert {
  alert_id: string;
  goat_id: string | null;
  alert_type: string;
  severity: "info" | "warning" | "critical";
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

export interface HealthStatusOverride {
  overrideId: string;
  goatId: string;
  status: "healthy" | "sick" | "critical";
  suspectedCondition: string;
  reason: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  expiresAt?: string | null;
  clearedAt?: string | null;
}

export interface PresenceVerification {
  verificationId: string;
  goatId: string;
  verifiedPresent: boolean;
  reason: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface AuditEntry {
  audit_id: string;
  username: string;
  role: string;
  action: string;
  goat_id: string | null;
  field: string | null;
  previous_value: string | null;
  new_value: string | null;
  reason: string | null;
  created_at: string;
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
  summary: string;
  points: string[];
  affectedGoats: AffectedGoat[];
  recommendedActions: string[];
  spokenText: string;
  intent: SupervisorIntent;
  severity?: "normal" | "warning" | "critical";
  relatedGoatIds: string[];
  relatedAlertIds: string[];
  text: string;
  answer: string;
  sources: string[];
  supported: boolean;
  reasoningTrace?: string[];
  modelUsed?: string;
}

export interface IlmuVisionResult {
  predicted_condition: "none" | "anemia" | "orf" | "pneumonia_risk";
  famacha_score: number | null;
  confidence_scores: Record<string, number>;
  image_quality_score: number;
  requires_review: boolean;
  observations: string[];
  summary: string;
  model_version: string;
  disclaimer: string;
  fallback?: boolean;
}

export interface FieldCheckin {
  id: string;
  goat_id: string;
  operator_alias: string;
  observation: string;
  status_seen: "healthy" | "needs_attention" | "verified_present";
  consent_confirmed: boolean;
  created_at: string;
}

/* API helpers */

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`/api${path}`);
  if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
  return res.json();
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path}: ${res.status}`);
  return res.json();
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PATCH ${path}: ${res.status}`);
  return res.json();
}

export async function apiDelete<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`DELETE ${path}: ${res.status}`);
  return res.json();
}
