import crypto from "node:crypto";
import type { Clock } from "./clock.js";
import type { Db } from "./db.js";
import type { EventBus } from "./events.js";
import type { MLProvider, ScanEvent, RawScanInput } from "./types.js";

export interface OrchestratorConfig {
  lowConfidenceThreshold: number;
}

/**
 * ScanOrchestrator: turns one RFID-triggered raw scan into one unified scan
 * record, updates presence/health, generates alerts/actions and publishes a
 * dashboard update. Hardware specifics stay out of route handlers.
 */
export class ScanOrchestrator {
  constructor(
    private db: Db,
    private clock: Clock,
    private ml: MLProvider,
    private bus: EventBus,
    private config: OrchestratorConfig
  ) {}

  async process(raw: RawScanInput): Promise<ScanEvent | { error: string }> {
    const goat = this.db.getGoatByTag(raw.tag_id);
    if (!goat) return { error: `Unknown RFID tag ${raw.tag_id}` };

    const nowIso = raw.time_scan || this.clock.now().toISOString();
    const scanId = this.db.nextScanId();

    // Update presence immediately: an RFID detection confirms presence even
    // if the health sensors fail (partial/failed scan still proves presence).
    this.updatePresence(goat.goat_id, nowIso);

    let scan: ScanEvent;
    if (raw.temperature_quality !== "valid") {
      // Sensor failure -> partial scan: presence confirmed, health unchanged.
      scan = {
        scan_id: scanId,
        goat_id: goat.goat_id,
        tag_id: raw.tag_id,
        time_scan: nowIso,
        rfid_reader_id: raw.rfid_reader_id,
        location: raw.location,
        rfid_detected: true,
        temperature_c: raw.temperature_c,
        temperature_quality: raw.temperature_quality,
        image_quality_score: null,
        scan_status: "partial",
        presence_status: "present",
        health_status: goat.health_status,
        suspected_condition: goat.suspected_condition,
        confidence_scores: null,
        famacha_score: null,
        model_version: null,
        requires_review: true,
      };
      this.db.insertScan(scan);
      this.createScanFailureAction(goat.goat_id, scanId, "partial scan: IR sensor failed");
    } else {
      let ml;
      try {
        ml = await this.ml.predict({
          scan_id: scanId,
          goat_id: goat.goat_id,
          tag_id: raw.tag_id,
          timestamp: nowIso,
          temperature_c: raw.temperature_c,
          // Camera payload is passed to the ML service but never persisted.
          camera_payload: raw.camera_payload,
        });
      } catch (err) {
        // ML failure must not crash the pipeline; record a partial scan needing review.
        scan = {
          scan_id: scanId,
          goat_id: goat.goat_id,
          tag_id: raw.tag_id,
          time_scan: nowIso,
          rfid_reader_id: raw.rfid_reader_id,
          location: raw.location,
          rfid_detected: true,
          temperature_c: raw.temperature_c,
          temperature_quality: raw.temperature_quality,
          image_quality_score: null,
          scan_status: "failed",
          presence_status: "present",
          health_status: goat.health_status,
          suspected_condition: goat.suspected_condition,
          confidence_scores: null,
          famacha_score: null,
          model_version: null,
          requires_review: true,
        };
        this.db.insertScan(scan);
        this.createScanFailureAction(goat.goat_id, scanId, `ML inference failed: ${(err as Error).message}`);
        this.publish("scan", scan, nowIso);
        return scan;
      }

      const top = Math.max(ml.confidence_scores.healthy, ml.confidence_scores.anemia, ml.confidence_scores.orf, ml.confidence_scores.pneumonia_risk);
      const lowConfidence = top < this.config.lowConfidenceThreshold;

      const { health_status, suspected_condition } = lowConfidence
        ? { health_status: goat.health_status, suspected_condition: goat.suspected_condition }
        : classify(ml.confidence_scores);

      scan = {
        scan_id: scanId,
        goat_id: goat.goat_id,
        tag_id: raw.tag_id,
        time_scan: nowIso,
        rfid_reader_id: raw.rfid_reader_id,
        location: raw.location,
        rfid_detected: true,
        temperature_c: raw.temperature_c,
        temperature_quality: raw.temperature_quality,
        image_quality_score: ml.image_quality_score,
        scan_status: "completed",
        presence_status: "present",
        health_status,
        suspected_condition,
        confidence_scores: ml.confidence_scores,
        famacha_score: ml.famacha_score,
        model_version: ml.model_version,
        requires_review: ml.requires_review || lowConfidence,
      };
      this.db.insertScan(scan);
      this.db.updateGoatStatus(goat.goat_id, {
        health_status,
        suspected_condition,
        last_scan_time: nowIso,
      });

      if (lowConfidence) {
        this.createScanFailureAction(goat.goat_id, scanId, "low-confidence prediction; repeat scan recommended");
      }
      this.publish("scan", scan, nowIso);
      this.publish("goat_status", { goat_id: goat.goat_id, health_status, presence_status: "present" }, nowIso);
    }

    // Proof-of-Life: append-only, tamper-evident, chained hash.
    const prev = this.db.listProofOfLife(goat.goat_id, 1)[0];
    const polRecord = {
      goat_id: goat.goat_id,
      tag_id: raw.tag_id,
      owner_id: goat.owner_id,
      scan_id: scanId,
      timestamp: nowIso,
      reader_id: raw.rfid_reader_id,
    };
    this.db.insertProofOfLife({
      record_id: this.db.nextPolId(),
      ...polRecord,
      previous_hash: prev?.record_hash ?? null,
      record_hash: hashOf(prev?.record_hash ?? null, polRecord),
    });

    this.publish("scan", scan, nowIso);
    return scan;
  }

  private updatePresence(goatId: string, whenIso: string) {
    this.db.updateGoatStatus(goatId, { presence_status: "present", last_scan_time: whenIso });
    for (const type of ["MIA", "overdue"]) {
      const active = this.db.findActiveAlert(goatId, type);
      if (active) {
        this.db.resolveAlert(active.alert_id, whenIso);
        this.publish("alert_resolved", { alert_id: active.alert_id, goat_id: goatId, reason: "goat scanned again" }, whenIso);
      }
    }
  }

  private createScanFailureAction(goatId: string, scanId: string, reason: string) {
    const action = {
      action_id: this.db.nextActionId(),
      goat_id: goatId,
      alert_id: null,
      priority: "medium" as const,
      action: `Repeat scan for ${goatId} (${reason}).`,
      assigned_to: "Farm Supervisor",
      status: "pending" as const,
      created_at: this.clock.now().toISOString(),
      completed_at: null,
      notes: `Related scan: ${scanId}`,
    };
    this.db.insertAction(action);
    this.publish("action", action, action.created_at);
  }

  private publish(type: Parameters<EventBus["publish"]>[0], payload: unknown, at: string) {
    this.bus.publish(type, payload, at);
  }
}

function classify(c: { healthy: number; anemia: number; orf: number; pneumonia_risk: number }): { health_status: "healthy" | "sick" | "critical"; suspected_condition: "none" | "anemia" | "orf" | "pneumonia_risk" } {
  
  const entries = Object.entries(c).sort((a, b) => b[1] - a[1]);
  const [topName, topScore] = entries[0];
  if (topName === "healthy" || topScore < 0.6) {
    return { health_status: "healthy", suspected_condition: "none" };
  }
  // Moderate confidence -> sick screening; strong high-risk confidence -> critical.
  const severity: "sick" | "critical" = topScore >= 0.85 ? "critical" : "sick";
  return { health_status: severity, suspected_condition: topName as "anemia" | "orf" | "pneumonia_risk" };
}

function hashOf(prev: string | null, record: Record<string, unknown>): string {
  return crypto.createHash("sha256").update((prev ?? "") + JSON.stringify(record)).digest("hex");
}
