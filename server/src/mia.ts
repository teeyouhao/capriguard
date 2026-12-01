import type { Clock } from "./clock.js";
import type { Db } from "./db.js";
import type { Alert } from "./types.js";
import type { EventBus } from "./events.js";

export interface MiaThresholds {
  overdueAfterHours: number;
  missingAfterHours: number;
}

/**
 * MIA engine: evaluates presence for every active goat against configurable
 * thresholds. Reader-offline freezes automated MIA decisions; duplicates are
 * prevented; a new scan auto-resolves an active MIA alert.
 */
export class MiaEngine {
  constructor(
    private db: Db,
    private clock: Clock,
    private thresholds: MiaThresholds,
    private bus: EventBus
  ) {}

  private emit(type: Parameters<EventBus["publish"]>[0], payload: unknown) {
    this.bus.publish(type, payload, this.clock.now().toISOString());
  }

  evaluateAll(): Alert[] {
    const created: Alert[] = [];
    const now = this.clock.now();
    const nowIso = now.toISOString();
    const readerOnline = this.db.getReaderStatus() === "online";

    for (const goat of this.db.listGoats()) {
      if (!goat.active || (goat.restriction && goat.restriction !== "active")) continue;

      if (!readerOnline) {
        // Safeguard: never create MIA/overdue alerts while the reader is offline.
        continue;
      }

      const lastScanTime = goat.last_scan_time ? new Date(goat.last_scan_time) : null;
      const hoursSince = lastScanTime ? (now.getTime() - lastScanTime.getTime()) / 3_600_000 : Infinity;

      if (hoursSince >= this.thresholds.missingAfterHours) {
        if (goat.presence_status !== "missing") {
          this.db.updateGoatStatus(goat.goat_id, { presence_status: "missing" });
        }
        if (!this.db.findActiveAlert(goat.goat_id, "MIA")) {
          const alert: Alert = {
            alert_id: this.db.nextAlertId(),
            goat_id: goat.goat_id,
            alert_type: "MIA",
            severity: "critical",
            created_at: nowIso,
            message: `${goat.goat_id} has not completed a scan for at least ${this.thresholds.missingAfterHours} hours.`,
            reason: `Last Scan was ${goat.last_scan_time ?? "never"} (${Math.floor(hoursSince)} hours ago as of ${nowIso}).`,
            recommended_action: "Inspect the enclosure and verify the scanning station.",
            acknowledged: false,
            resolved: false,
          };
          this.db.insertAlert(alert);
          created.push(alert);
          this.emit("alert", alert);
        }
      } else if (hoursSince >= this.thresholds.overdueAfterHours) {
        if (goat.presence_status !== "overdue") {
          this.db.updateGoatStatus(goat.goat_id, { presence_status: "overdue" });
        }
        if (!this.db.findActiveAlert(goat.goat_id, "overdue")) {
          const alert: Alert = {
            alert_id: this.db.nextAlertId(),
            goat_id: goat.goat_id,
            alert_type: "overdue",
            severity: "warning",
            created_at: nowIso,
            message: `${goat.goat_id} is overdue: no scan for ${Math.floor(hoursSince)} hours.`,
            reason: `Last Scan was ${goat.last_scan_time ?? "never"}.`,
            recommended_action: "Check whether the goat is avoiding the station; consider a repeat scan.",
            acknowledged: false,
            resolved: false,
          };
          this.db.insertAlert(alert);
          created.push(alert);
          this.emit("alert", alert);
        }
      } else {
        if (goat.presence_status !== "present") {
          this.db.updateGoatStatus(goat.goat_id, { presence_status: "present" });
          // A scanning goat that becomes present again auto-resolves its active MIA/overdue alerts.
          for (const type of ["MIA", "overdue"]) {
            const active = this.db.findActiveAlert(goat.goat_id, type);
            if (active) {
              this.db.resolveAlert(active.alert_id, nowIso);
              this.emit("alert_resolved", { alert_id: active.alert_id, goat_id: goat.goat_id, reason: "new scan received" });
            }
          }
        }
      }
    }
    return created;
  }

  /** Called after a successful RFID-triggered scan: restores presence and resolves MIA alerts. */
  onScanReceived(goatId: string, whenIso: string) {
    const goat = this.db.getGoat(goatId);
    if (!goat) return;
    this.db.updateGoatStatus(goatId, { presence_status: "present", last_scan_time: whenIso });
    for (const type of ["MIA", "overdue"]) {
      const active = this.db.findActiveAlert(goatId, type);
      if (active) {
        this.db.resolveAlert(active.alert_id, whenIso);
        this.emit("alert_resolved", { alert_id: active.alert_id, goat_id: goatId, reason: "goat scanned again" });
      }
    }
    this.emit("goat_status", { goat_id: goatId, presence_status: "present" });
  }
}

