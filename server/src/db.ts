import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import type {
  ActionItem,
  Alert,
  FarmDataset,
  FarmSummary,
  Goat,
  ProofOfLifeRecord,
  ScanEvent,
} from "./types.js";

/** Thin data-access layer over SQLite. Route handlers never touch SQL. */
export class Db {
  readonly db: DatabaseSync;

  constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.migrate();
    // Idempotent column additions (SQLite has no IF NOT EXISTS for columns).
    const cols = this.db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === "language")) {
      this.db.exec("ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'en'");
    }
    const goatCols = this.db.prepare("PRAGMA table_info(goats)").all() as Array<{ name: string }>;
    if (!goatCols.some((c) => c.name === "version")) {
      this.db.exec("ALTER TABLE goats ADD COLUMN version INTEGER NOT NULL DEFAULT 1");
    }
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS goats (
        goat_id TEXT PRIMARY KEY,
        tag_id TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        breed TEXT NOT NULL,
        sex TEXT NOT NULL,
        age_months INTEGER NOT NULL,
        owner_id TEXT NOT NULL,
        registration_time TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        restriction TEXT NOT NULL DEFAULT 'active',
        last_scan_time TEXT,
        presence_status TEXT NOT NULL,
        health_status TEXT NOT NULL,
        suspected_condition TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS audit_log (
        audit_id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        role TEXT NOT NULL,
        action TEXT NOT NULL,
        goat_id TEXT,
        field TEXT,
        previous_value TEXT,
        new_value TEXT,
        reason TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS health_overrides (
        override_id TEXT PRIMARY KEY,
        goat_id TEXT NOT NULL,
        status TEXT NOT NULL,
        suspected_condition TEXT NOT NULL,
        reason TEXT NOT NULL,
        notes TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT,
        cleared_at TEXT
      );
      CREATE TABLE IF NOT EXISTS presence_verifications (
        verification_id TEXT PRIMARY KEY,
        goat_id TEXT NOT NULL,
        verified_present INTEGER NOT NULL,
        reason TEXT NOT NULL,
        notes TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS scan_events (
        scan_id TEXT PRIMARY KEY,
        goat_id TEXT NOT NULL REFERENCES goats(goat_id),
        tag_id TEXT NOT NULL,
        time_scan TEXT NOT NULL,
        rfid_reader_id TEXT NOT NULL,
        location TEXT NOT NULL,
        rfid_detected INTEGER NOT NULL,
        temperature_c REAL,
        temperature_quality TEXT NOT NULL,
        image_quality_score REAL,
        scan_status TEXT NOT NULL,
        presence_status TEXT NOT NULL,
        health_status TEXT NOT NULL,
        suspected_condition TEXT NOT NULL,
        confidence_scores TEXT,
        famacha_score INTEGER,
        model_version TEXT,
        requires_review INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_scan_goat_time ON scan_events(goat_id, time_scan DESC);
      CREATE TABLE IF NOT EXISTS health_predictions (
        prediction_id TEXT PRIMARY KEY,
        scan_id TEXT NOT NULL REFERENCES scan_events(scan_id),
        goat_id TEXT NOT NULL,
        predicted_condition TEXT NOT NULL,
        confidence_scores TEXT NOT NULL,
        famacha_score INTEGER,
        image_quality_score REAL,
        requires_review INTEGER NOT NULL DEFAULT 0,
        model_version TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS alerts (
        alert_id TEXT PRIMARY KEY,
        goat_id TEXT,
        alert_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        created_at TEXT NOT NULL,
        message TEXT NOT NULL,
        reason TEXT DEFAULT '',
        recommended_action TEXT NOT NULL,
        acknowledged INTEGER NOT NULL DEFAULT 0,
        resolved INTEGER NOT NULL DEFAULT 0,
        resolved_at TEXT
      );
      CREATE TABLE IF NOT EXISTS action_items (
        action_id TEXT PRIMARY KEY,
        goat_id TEXT,
        alert_id TEXT,
        priority TEXT NOT NULL,
        action TEXT NOT NULL,
        assigned_to TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        completed_at TEXT,
        notes TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS proof_of_life_logs (
        record_id TEXT PRIMARY KEY,
        goat_id TEXT NOT NULL,
        tag_id TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        scan_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        reader_id TEXT NOT NULL,
        previous_hash TEXT,
        record_hash TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS chat_sessions (
        session_id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS chat_messages (
        message_id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        answer_json TEXT,
        stopped INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES chat_sessions(session_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id);
      CREATE TABLE IF NOT EXISTS chat_memos (
        memo_id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES chat_sessions(session_id) ON DELETE CASCADE
      );
    `);
    try { this.db.exec("ALTER TABLE goats ADD COLUMN pregnant INTEGER NOT NULL DEFAULT 0"); } catch { /* exists */ }
    try { this.db.exec("ALTER TABLE goats ADD COLUMN days_pregnant INTEGER NOT NULL DEFAULT 0"); } catch { /* exists */ }
  }

  get datasetGeneratedAt(): string | null {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'dataset_generated_at'").get() as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  }

  getReaderStatus(): "online" | "offline" {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'rfid_reader_status'").get() as
      | { value: string }
      | undefined;
    return (row?.value as "online" | "offline") ?? "online";
  }

  setReaderStatus(status: "online" | "offline") {
    this.db
      .prepare(
        "INSERT INTO meta(key,value) VALUES('rfid_reader_status',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value"
      )
      .run(status);
  }

  seed(dataset: FarmDataset) {
    const run = () => {
      // Idempotent: skip if this dataset version is already loaded.
      const existing = this.db
        .prepare("SELECT value FROM meta WHERE key = 'dataset_version'")
        .get() as { value: string } | undefined;
      if (existing?.value === dataset.metadata.version && this.db.prepare("SELECT COUNT(*) c FROM goats").get() !== undefined) {
        const count = (this.db.prepare("SELECT COUNT(*) AS c FROM goats").get() as { c: number }).c;
        if (count === dataset.goats.length) {
          // Ensure pregnant flags from updated dataset are synced if none are set yet
          const pregCount = (this.db.prepare("SELECT COUNT(*) AS c FROM goats WHERE pregnant = 1").get() as { c: number }).c;
          if (pregCount === 0) {
            const upd = this.db.prepare("UPDATE goats SET sex = ?, pregnant = ?, days_pregnant = ? WHERE goat_id = ?");
            for (const g of dataset.goats) {
              if (g.pregnant) upd.run(g.sex, 1, g.days_pregnant ?? 0, g.goat_id);
            }
          }
          return;
        }
      }

      this.db.exec("DELETE FROM proof_of_life_logs; DELETE FROM health_predictions; DELETE FROM scan_events; DELETE FROM action_items; DELETE FROM alerts; DELETE FROM goats;");

      const insGoat = this.db.prepare(
        `INSERT INTO goats (goat_id,tag_id,name,breed,sex,age_months,owner_id,registration_time,active,restriction,last_scan_time,presence_status,health_status,suspected_condition,pregnant,days_pregnant)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      );
      for (const g of dataset.goats) {
        insGoat.run(
          g.goat_id, g.tag_id, g.name, g.breed, g.sex, g.age_months, g.owner_id,
          g.registration_time, g.active ? 1 : 0, g.restriction ?? "active",
          g.last_scan_time, g.presence_status, g.health_status, g.suspected_condition,
          g.pregnant ? 1 : 0, g.days_pregnant ?? 0
        );
      }

      const insScan = this.db.prepare(
        `INSERT INTO scan_events (scan_id,goat_id,tag_id,time_scan,rfid_reader_id,location,rfid_detected,temperature_c,temperature_quality,image_quality_score,scan_status,presence_status,health_status,suspected_condition,confidence_scores,famacha_score,model_version,requires_review)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      );
      for (const s of dataset.scan_events) {
        insScan.run(
          s.scan_id, s.goat_id, s.tag_id, s.time_scan, s.rfid_reader_id, s.location,
          s.rfid_detected ? 1 : 0, s.temperature_c, s.temperature_quality, s.image_quality_score,
          s.scan_status, s.presence_status, s.health_status, s.suspected_condition,
          s.confidence_scores ? JSON.stringify(s.confidence_scores) : null,
          s.famacha_score, s.model_version, s.requires_review ? 1 : 0
        );
      }

      const insPred = this.db.prepare(
        `INSERT INTO health_predictions (prediction_id,scan_id,goat_id,predicted_condition,confidence_scores,famacha_score,image_quality_score,requires_review,model_version,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      );
      for (const p of dataset.health_predictions) {
        insPred.run(
          p.prediction_id, p.scan_id, p.goat_id, p.predicted_condition,
          JSON.stringify(p.confidence_scores), p.famacha_score, p.image_quality_score,
          p.requires_review ? 1 : 0, p.model_version, p.created_at
        );
      }

      const insAlert = this.db.prepare(
        `INSERT INTO alerts (alert_id,goat_id,alert_type,severity,created_at,message,reason,recommended_action,acknowledged,resolved)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      );
      for (const a of dataset.alerts) {
        insAlert.run(
          a.alert_id, a.goat_id, a.alert_type, a.severity, a.created_at, a.message,
          a.reason ?? "", a.recommended_action, a.acknowledged ? 1 : 0, a.resolved ? 1 : 0
        );
      }

      const insAction = this.db.prepare(
        `INSERT INTO action_items (action_id,goat_id,alert_id,priority,action,assigned_to,status,created_at,completed_at,notes)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      );
      for (const a of dataset.action_items) {
        insAction.run(
          a.action_id, a.goat_id, a.alert_id, a.priority, a.action, a.assigned_to,
          a.status, a.created_at, a.completed_at, a.notes
        );
      }

      const insPol = this.db.prepare(
        `INSERT INTO proof_of_life_logs (record_id,goat_id,tag_id,owner_id,scan_id,timestamp,reader_id,previous_hash,record_hash)
         VALUES (?,?,?,?,?,?,?,?,?)`
      );
      for (const p of dataset.proof_of_life_logs) {
        insPol.run(p.record_id, p.goat_id, p.tag_id, p.owner_id, p.scan_id, p.timestamp, p.reader_id, p.previous_hash, p.record_hash);
      }

      this.db
        .prepare(
          "INSERT INTO meta(key,value) VALUES('dataset_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value"
        )
        .run(dataset.metadata.version);
      this.db
        .prepare(
          "INSERT INTO meta(key,value) VALUES('dataset_generated_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value"
        )
        .run(dataset.metadata.generated_at);
    };
    this.db.exec("BEGIN");
    try {
      run();
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  listGoats(): Goat[] {
    const rows = this.db.prepare("SELECT * FROM goats ORDER BY goat_id").all() as any[];
    return rows.map(rowToGoat);
  }

  getGoat(goatId: string): Goat | undefined {
    const row = this.db.prepare("SELECT * FROM goats WHERE goat_id = ?").get(goatId) as any;
    return row ? rowToGoat(row) : undefined;
  }

  getGoatByTag(tagId: string): Goat | undefined {
    const row = this.db.prepare("SELECT * FROM goats WHERE tag_id = ?").get(tagId) as any;
    return row ? rowToGoat(row) : undefined;
  }

  updateGoatStatus(goatId: string, fields: Partial<Pick<Goat, "last_scan_time" | "presence_status" | "health_status" | "suspected_condition" | "restriction" | "active">>) {
    const sets: string[] = [];
    const vals: (string | number | null)[] = [];
    const map: Record<string, string> = {
      last_scan_time: "last_scan_time",
      presence_status: "presence_status",
      health_status: "health_status",
      suspected_condition: "suspected_condition",
      restriction: "restriction",
      active: "active",
    };
    for (const [k, col] of Object.entries(map)) {
      if (k in fields) {
        sets.push(`${col} = ?`);
      vals.push(k === "active" ? ((fields as any)[k] ? 1 : 0) : ((fields as any)[k] as string | number | null));
      }
    }
    if (!sets.length) return;
    vals.push(goatId);
    this.db.prepare(`UPDATE goats SET ${sets.join(", ")} WHERE goat_id = ?`).run(...vals);
  }

  listScansForGoat(goatId: string, limit: number, offset: number): ScanEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM scan_events WHERE goat_id = ? ORDER BY time_scan DESC LIMIT ? OFFSET ?")
      .all(goatId, limit, offset) as any[];
    return rows.map(rowToScan);
  }

  countScansForGoat(goatId: string): number {
    return (this.db.prepare("SELECT COUNT(*) c FROM scan_events WHERE goat_id = ?").get(goatId) as { c: number }).c;
  }

  getScan(scanId: string): ScanEvent | undefined {
    const row = this.db.prepare("SELECT * FROM scan_events WHERE scan_id = ?").get(scanId) as any;
    return row ? rowToScan(row) : undefined;
  }

  getLatestScan(goatId: string): ScanEvent | undefined {
    const row = this.db
      .prepare("SELECT * FROM scan_events WHERE goat_id = ? ORDER BY time_scan DESC LIMIT 1")
      .get(goatId) as any;
    return row ? rowToScan(row) : undefined;
  }

  insertScan(s: ScanEvent) {
    this.db.prepare(
      `INSERT INTO scan_events (scan_id,goat_id,tag_id,time_scan,rfid_reader_id,location,rfid_detected,temperature_c,temperature_quality,image_quality_score,scan_status,presence_status,health_status,suspected_condition,confidence_scores,famacha_score,model_version,requires_review)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      s.scan_id, s.goat_id, s.tag_id, s.time_scan, s.rfid_reader_id, s.location,
      s.rfid_detected ? 1 : 0, s.temperature_c, s.temperature_quality, s.image_quality_score,
      s.scan_status, s.presence_status, s.health_status, s.suspected_condition,
      s.confidence_scores ? JSON.stringify(s.confidence_scores) : null,
      s.famacha_score, s.model_version, s.requires_review ? 1 : 0
    );
  }

  nextScanId(): string {
    const row = this.db.prepare("SELECT scan_id FROM scan_events ORDER BY scan_id DESC LIMIT 1").get() as
      | { scan_id: string }
      | undefined;
    const num = row ? parseInt(row.scan_id.replace("SCAN-", ""), 10) : 10000;
    return `SCAN-${num + 1}`;
  }

  listAlerts(): Alert[] {
    const rows = this.db.prepare("SELECT * FROM alerts ORDER BY resolved ASC, created_at DESC").all() as any[];
    return rows.map(rowToAlert);
  }

  getAlert(alertId: string): Alert | undefined {
    const row = this.db.prepare("SELECT * FROM alerts WHERE alert_id = ?").get(alertId) as any;
    return row ? rowToAlert(row) : undefined;
  }

  findActiveAlert(goatId: string, alertType: string): Alert | undefined {
    const row = this.db
      .prepare("SELECT * FROM alerts WHERE goat_id = ? AND alert_type = ? AND resolved = 0")
      .get(goatId, alertType) as any;
    return row ? rowToAlert(row) : undefined;
  }

  insertAlert(a: Alert) {
    this.db.prepare(
      `INSERT INTO alerts (alert_id,goat_id,alert_type,severity,created_at,message,reason,recommended_action,acknowledged,resolved)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    ).run(a.alert_id, a.goat_id, a.alert_type, a.severity, a.created_at, a.message, a.reason ?? "", a.recommended_action, a.acknowledged ? 1 : 0, a.resolved ? 1 : 0);
  }

  setAlertAcknowledged(alertId: string, ack: boolean) {
    this.db.prepare("UPDATE alerts SET acknowledged = ? WHERE alert_id = ?").run(ack ? 1 : 0, alertId);
  }

  resolveAlert(alertId: string, whenIso: string) {
    this.db.prepare("UPDATE alerts SET resolved = 1, resolved_at = ? WHERE alert_id = ?").run(whenIso, alertId);
  }

  nextAlertId(): string {
    const row = this.db.prepare("SELECT alert_id FROM alerts ORDER BY alert_id DESC LIMIT 1").get() as
      | { alert_id: string }
      | undefined;
    const num = row ? parseInt(row.alert_id.replace("ALT-", ""), 10) : 0;
    return `ALT-${String(num + 1).padStart(3, "0")}`;
  }

  listActions(): ActionItem[] {
    const rows = this.db
      .prepare("SELECT * FROM action_items ORDER BY status ASC, CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, created_at DESC")
      .all() as any[];
    return rows.map(rowToAction);
  }

  getAction(actionId: string): ActionItem | undefined {
    const row = this.db.prepare("SELECT * FROM action_items WHERE action_id = ?").get(actionId) as any;
    return row ? rowToAction(row) : undefined;
  }

  insertAction(a: ActionItem) {
    this.db.prepare(
      `INSERT INTO action_items (action_id,goat_id,alert_id,priority,action,assigned_to,status,created_at,completed_at,notes)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    ).run(a.action_id, a.goat_id, a.alert_id, a.priority, a.action, a.assigned_to, a.status, a.created_at, a.completed_at, a.notes);
  }

  completeAction(actionId: string, whenIso: string, notes?: string) {
    if (notes !== undefined) {
      this.db.prepare("UPDATE action_items SET status='completed', completed_at=?, notes=? WHERE action_id=?").run(whenIso, notes, actionId);
    } else {
      this.db.prepare("UPDATE action_items SET status='completed', completed_at=? WHERE action_id=?").run(whenIso, actionId);
    }
  }

  updateAction(actionId: string, fields: Partial<Pick<ActionItem, "assigned_to" | "status" | "notes">>) {
    const sets: string[] = [];
    const vals: (string | number | null)[] = [];
    if (fields.assigned_to !== undefined) { sets.push("assigned_to=?"); vals.push(fields.assigned_to); }
    if (fields.status !== undefined) { sets.push("status=?"); vals.push(fields.status); }
    if (fields.notes !== undefined) { sets.push("notes=?"); vals.push(fields.notes); }
    if (!sets.length) return;
    vals.push(actionId);
    this.db.prepare(`UPDATE action_items SET ${sets.join(", ")} WHERE action_id = ?`).run(...vals);
  }

  nextActionId(): string {
    const row = this.db.prepare("SELECT action_id FROM action_items ORDER BY action_id DESC LIMIT 1").get() as
      | { action_id: string }
      | undefined;
    const num = row ? parseInt(row.action_id.replace("ACT-", ""), 10) : 0;
    return `ACT-${String(num + 1).padStart(3, "0")}`;
  }

  listProofOfLife(goatId?: string, limit = 50, offset = 0): ProofOfLifeRecord[] {
    const rows = goatId
      ? this.db.prepare("SELECT * FROM proof_of_life_logs WHERE goat_id=? ORDER BY timestamp DESC LIMIT ? OFFSET ?").all(goatId, limit, offset) as any[]
      : this.db.prepare("SELECT * FROM proof_of_life_logs ORDER BY timestamp DESC LIMIT ? OFFSET ?").all(limit, offset) as any[];
    return rows.map((r) => ({
      record_id: r.record_id,
      goat_id: r.goat_id,
      tag_id: r.tag_id,
      owner_id: r.owner_id,
      scan_id: r.scan_id,
      timestamp: r.timestamp,
      reader_id: r.reader_id,
      previous_hash: r.previous_hash,
      record_hash: r.record_hash,
    }));
  }

  insertProofOfLife(p: ProofOfLifeRecord) {
    this.db.prepare(
      `INSERT INTO proof_of_life_logs (record_id,goat_id,tag_id,owner_id,scan_id,timestamp,reader_id,previous_hash,record_hash)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(p.record_id, p.goat_id, p.tag_id, p.owner_id, p.scan_id, p.timestamp, p.reader_id, p.previous_hash, p.record_hash);
  }

  nextPolId(): string {
    const row = this.db.prepare("SELECT record_id FROM proof_of_life_logs ORDER BY record_id DESC LIMIT 1").get() as
      | { record_id: string }
      | undefined;
    const num = row ? parseInt(row.record_id.replace("POL-", ""), 10) : 30000;
    return `POL-${num + 1}`;
  }

  listPredictionsForGoat(goatId: string, limit = 100): any[] {
    const rows = this.db
      .prepare("SELECT * FROM health_predictions WHERE goat_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(goatId, limit) as any[];
    return rows.map((r) => ({
      prediction_id: r.prediction_id,
      scan_id: r.scan_id,
      goat_id: r.goat_id,
      predicted_condition: r.predicted_condition,
      confidence_scores: JSON.parse(r.confidence_scores),
      famacha_score: r.famacha_score,
      image_quality_score: r.image_quality_score,
      requires_review: !!r.requires_review,
      model_version: r.model_version,
      created_at: r.created_at,
    }));
  }

  farmSummary(nowIso: string): FarmSummary {
    const goats = this.listGoats();
    const active = goats.filter((g) => g.active);
    const presence = { present: 0, overdue: 0, missing: 0 };
    const health = { healthy: 0, sick: 0, critical: 0 };
    const conditions: Record<string, number> = {};
    for (const g of active) {
      presence[g.presence_status] = (presence[g.presence_status] ?? 0) + 1;
      if (g.health_status === "healthy") health.healthy++;
      else if (g.health_status === "sick") health.sick++;
      else if (g.health_status === "critical") health.critical++;
      conditions[g.suspected_condition] = (conditions[g.suspected_condition] ?? 0) + 1;
    }
    const openAlerts = (this.db.prepare("SELECT COUNT(*) c FROM alerts WHERE resolved=0").get() as { c: number }).c;
    const pending = (this.db.prepare("SELECT COUNT(*) c FROM action_items WHERE status != 'completed'").get() as { c: number }).c;
    return {
      generated_at: nowIso,
      total_goats: goats.length,
      active_goats: active.length,
      presence,
      health,
      suspected_conditions: conditions,
      open_alerts: openAlerts,
      pending_actions: pending,
      rfid_reader_status: this.getReaderStatus(),
    };
  }

  // ---- goat registration / removal (owner operations) ----
  insertGoat(g: {
    goat_id: string; tag_id: string; name: string; breed: string; sex: string;
    age_months: number; owner_id: string; registration_time: string;
    active: boolean; restriction: string; last_scan_time: string | null;
    presence_status: string; health_status: string; suspected_condition: string;
    pregnant?: boolean; days_pregnant?: number;
  }) {
    this.db.prepare(
      `INSERT INTO goats (goat_id,tag_id,name,breed,sex,age_months,owner_id,registration_time,active,restriction,last_scan_time,presence_status,health_status,suspected_condition,pregnant,days_pregnant)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      g.goat_id, g.tag_id, g.name, g.breed, g.sex, g.age_months, g.owner_id,
      g.registration_time, g.active ? 1 : 0, g.restriction, g.last_scan_time,
      g.presence_status, g.health_status, g.suspected_condition,
      g.pregnant ? 1 : 0, g.days_pregnant ?? 0
    );
  }

  nextGoatId(): string {
    const rows = this.db.prepare("SELECT goat_id FROM goats ORDER BY goat_id DESC LIMIT 1").all() as Array<{ goat_id: string }>;
    const max = rows.reduce((m, r) => Math.max(m, parseInt(r.goat_id.replace("G", ""), 10) || 0), 0);
    return `G${String(max + 1).padStart(3, "0")}`;
  }

  deleteGoat(goatId: string): boolean {
    // History (scans, predictions, PoL, overrides, verifications, audit) is
    // intentionally retained for traceability; only the goat record is removed.
    const res = this.db.prepare("DELETE FROM goats WHERE goat_id = ?").run(goatId);
    return res.changes > 0;
  }

  // ---- users ----
  insertUser(u: { username: string; passwordHash: string; role: string }) {
    this.db.prepare("INSERT INTO users (username, password_hash, role) VALUES (?,?,?)").run(u.username, u.passwordHash, u.role);
  }

  findUserByUsername(username: string): { id: number; username: string; passwordHash: string; role: string; language: string } | undefined {
    const r = this.db.prepare("SELECT * FROM users WHERE username = ?").get(username) as any;
    return r ? { id: r.id, username: r.username, passwordHash: r.password_hash, role: r.role, language: r.language ?? "en" } : undefined;
  }

  /** Preferred UI/chat language for an account: "en" | "zh" | "ms". */
  getUserLanguage(username: string): string {
    const r = this.db.prepare("SELECT language FROM users WHERE username = ?").get(username) as { language: string } | undefined;
    return r?.language ?? "en";
  }

  setUserLanguage(username: string, language: string): boolean {
    const res = this.db
      .prepare("UPDATE users SET language = ? WHERE username = ?")
      .run(language, username);
    return res.changes > 0;
  }

  // ---- audit log (append-only) ----
  appendAudit(a: { username: string; role: string; action: string; goatId?: string | null; field?: string | null; previousValue?: string | null; newValue?: string | null; reason?: string | null }) {
    const id = `AUD-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    this.db.prepare(
      "INSERT INTO audit_log (audit_id, username, role, action, goat_id, field, previous_value, new_value, reason, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
    ).run(id, a.username, a.role, a.action, a.goatId ?? null, a.field ?? null, a.previousValue ?? null, a.newValue ?? null, a.reason ?? null, new Date().toISOString());
  }

  listAuditForGoat(goatId: string, limit = 50): any[] {
    const rows = this.db
      .prepare("SELECT * FROM audit_log WHERE goat_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(goatId, limit) as any[];
    return rows.map((r) => ({
      audit_id: r.audit_id,
      username: r.username,
      role: r.role,
      action: r.action,
      goat_id: r.goat_id,
      field: r.field,
      previous_value: r.previous_value,
      new_value: r.new_value,
      reason: r.reason,
      created_at: r.created_at,
    }));
  }

  // ---- health overrides ----
  insertHealthOverride(o: { overrideId: string; goatId: string; status: string; suspectedCondition: string; reason: string; notes?: string; createdBy: string; createdAt: string; expiresAt?: string | null }) {
    this.db.prepare(
      "INSERT INTO health_overrides (override_id, goat_id, status, suspected_condition, reason, notes, created_by, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?,?)"
    ).run(o.overrideId, o.goatId, o.status, o.suspectedCondition, o.reason, o.notes ?? null, o.createdBy, o.createdAt, o.expiresAt ?? null);
  }

  getActiveHealthOverride(goatId: string, nowIso: string): any | null {
    const r = this.db.prepare(
      "SELECT * FROM health_overrides WHERE goat_id = ? AND cleared_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC LIMIT 1"
    ).get(goatId, nowIso) as any;
    return r ? {
      overrideId: r.override_id,
      goatId: r.goat_id,
      status: r.status,
      suspectedCondition: r.suspected_condition,
      reason: r.reason,
      notes: r.notes,
      createdBy: r.created_by,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      clearedAt: r.cleared_at,
    } : null;
  }

  clearHealthOverride(overrideId: string, clearedAtIso: string): boolean {
    const res = this.db.prepare("UPDATE health_overrides SET cleared_at = ? WHERE override_id = ? AND cleared_at IS NULL").run(clearedAtIso, overrideId);
    return res.changes > 0;
  }

  listHealthOverridesForGoat(goatId: string, limit = 20): any[] {
    const rows = this.db.prepare("SELECT * FROM health_overrides WHERE goat_id = ? ORDER BY created_at DESC LIMIT ?").all(goatId, limit) as any[];
    return rows.map((r) => ({
      overrideId: r.override_id, goatId: r.goat_id, status: r.status,
      suspectedCondition: r.suspected_condition, reason: r.reason, notes: r.notes,
      createdBy: r.created_by, createdAt: r.created_at, expiresAt: r.expires_at, clearedAt: r.cleared_at,
    }));
  }

  // ---- manual presence verifications ----
  insertPresenceVerification(v: { verificationId: string; goatId: string; reason: string; notes?: string; createdBy: string; createdAt: string }) {    this.db.prepare(
      "INSERT INTO presence_verifications (verification_id, goat_id, verified_present, reason, notes, created_by, created_at) VALUES (?,?,1,?,?,?,?)"
    ).run(v.verificationId, v.goatId, v.reason, v.notes ?? null, v.createdBy, v.createdAt);
  }

  listPresenceVerificationsForGoat(goatId: string, limit = 20): any[] {
    const rows = this.db.prepare("SELECT * FROM presence_verifications WHERE goat_id = ? ORDER BY created_at DESC LIMIT ?").all(goatId, limit) as any[];
    return rows.map((r) => ({
      verificationId: r.verification_id, goatId: r.goat_id, verifiedPresent: !!r.verified_present,
      reason: r.reason, notes: r.notes, createdBy: r.created_by, createdAt: r.created_at,
    }));
  }

  // ---- optimistic-concurrency goat edit ----
  updateGoatParams(goatId: string, expectedVersion: number, fields: { name?: string; breed?: string; sex?: string; age_months?: number; tag_id?: string; active?: boolean; restriction?: string; pregnant?: boolean; days_pregnant?: number }): { ok: boolean; conflict?: boolean; notFound?: boolean; duplicateTag?: boolean } {
    const row = this.db.prepare("SELECT version FROM goats WHERE goat_id = ?").get(goatId) as { version: number } | undefined;
    if (!row) return { ok: false, notFound: true };
    if (row.version !== expectedVersion) return { ok: false, conflict: true };
    const sets: string[] = ["version = version + 1"];
    const vals: (string | number)[] = [];
    const map: Record<string, string> = {
      name: "name", breed: "breed", sex: "sex", age_months: "age_months",
      tag_id: "tag_id", active: "active", restriction: "restriction",
      pregnant: "pregnant", days_pregnant: "days_pregnant",
    };
    for (const [k, col] of Object.entries(map)) {
      if ((fields as any)[k] !== undefined) {
        sets.push(`${col} = ?`);
        vals.push(k === "active" || k === "pregnant" ? ((fields as any)[k] ? 1 : 0) : (fields as any)[k]);
      }
    }
    try {
      const res = this.db.prepare(`UPDATE goats SET ${sets.join(", ")} WHERE goat_id = ? AND version = ?`).run(...vals, goatId, expectedVersion);
      return res.changes > 0 ? { ok: true } : { ok: false, conflict: true };
    } catch {
      return { ok: false, duplicateTag: true };
    }
  }

  // ---- supervisor chat persistence ----
  createChatSession(sessionId: string, username: string, title: string, nowIso: string) {
    this.db
      .prepare("INSERT INTO chat_sessions (session_id, username, title, created_at, updated_at) VALUES (?,?,?,?,?)")
      .run(sessionId, username, title, nowIso, nowIso);
  }

  listChatSessions(username: string): Array<{ session_id: string; title: string; created_at: string; updated_at: string; message_count: number }> {
    const rows = this.db
      .prepare(
        `SELECT s.*, (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.session_id) AS message_count
         FROM chat_sessions s WHERE s.username = ? ORDER BY s.updated_at DESC`
      )
      .all(username) as any[];
    return rows.map((r) => ({
      session_id: r.session_id,
      title: r.title,
      created_at: r.created_at,
      updated_at: r.updated_at,
      message_count: r.message_count,
    }));
  }

  getChatSession(sessionId: string, username: string): { session_id: string; title: string; created_at: string; updated_at: string } | undefined {
    const r = this.db
      .prepare("SELECT * FROM chat_sessions WHERE session_id = ? AND username = ?")
      .get(sessionId, username) as any;
    return r ? { session_id: r.session_id, title: r.title, created_at: r.created_at, updated_at: r.updated_at } : undefined;
  }

  touchChatSession(sessionId: string, nowIso: string, title?: string) {
    this.db
      .prepare("UPDATE chat_sessions SET updated_at = ?, title = COALESCE(?, title) WHERE session_id = ?")
      .run(nowIso, title ?? null, sessionId);
  }

  deleteChatSession(sessionId: string, username: string): boolean {
    const res = this.db.prepare("DELETE FROM chat_sessions WHERE session_id = ? AND username = ?").run(sessionId, username);
    return res.changes > 0;
  }

  appendChatMessage(m: { sessionId: string; role: "user" | "bot"; text: string; answerJson?: string | null; stopped?: boolean; createdAt: string }) {
    const r = this.db
      .prepare("INSERT INTO chat_messages (session_id, role, text, answer_json, stopped, created_at) VALUES (?,?,?,?,?,?)")
      .run(m.sessionId, m.role, m.text, m.answerJson ?? null, m.stopped ? 1 : 0, m.createdAt) as { lastInsertRowid: number | bigint };
    return Number(r.lastInsertRowid);
  }

  listChatMessages(sessionId: string): Array<{ message_id: number; role: "user" | "bot"; text: string; answer?: unknown; stopped: boolean; created_at: string }> {
    const rows = this.db
      .prepare("SELECT * FROM chat_messages WHERE session_id = ? ORDER BY message_id ASC")
      .all(sessionId) as any[];
    return rows.map((r) => ({
      message_id: r.message_id,
      role: r.role,
      text: r.text,
      answer: r.answer_json ? JSON.parse(r.answer_json) : undefined,
      stopped: !!r.stopped,
      created_at: r.created_at,
    }));
  }

  /** Drops the trailing bot answer (and its user question on regenerate) so the exchange can be re-asked. */
  deleteTrailingAnswer(sessionId: string, includeQuestion: boolean): number {
    const last = this.db
      .prepare("SELECT * FROM chat_messages WHERE session_id = ? ORDER BY message_id DESC LIMIT 1")
      .get(sessionId) as any;
    if (!last || last.role !== "bot") return 0;
    const from = includeQuestion ? Math.max(1, last.message_id - 1) : last.message_id;
    const res = this.db.prepare("DELETE FROM chat_messages WHERE session_id = ? AND message_id >= ?").run(sessionId, from) as unknown as { changes: number | bigint };
    return Number(res.changes);
  }

  /** Marks a partially streamed bot answer as stopped-in-place. */
  markChatMessageStopped(messageId: number) {
    this.db.prepare("UPDATE chat_messages SET stopped = 1 WHERE message_id = ?").run(messageId);
  }

  addChatMemo(sessionId: string, text: string, nowIso: string) {
    this.db.prepare("INSERT INTO chat_memos (session_id, text, created_at) VALUES (?,?,?)").run(sessionId, text, nowIso);
  }

  listChatMemos(sessionId: string): Array<{ memo_id: number; text: string; created_at: string }> {
    const rows = this.db
      .prepare("SELECT * FROM chat_memos WHERE session_id = ? ORDER BY memo_id ASC")
      .all(sessionId) as any[];
    return rows.map((r) => ({ memo_id: r.memo_id, text: r.text, created_at: r.created_at }));
  }

  close() {
    this.db.close();
  }
}

function rowToGoat(r: any): Goat & { version: number } {
  return {
    goat_id: r.goat_id,
    tag_id: r.tag_id,
    name: r.name,
    breed: r.breed,
    sex: r.sex,
    age_months: r.age_months,
    owner_id: r.owner_id,
    registration_time: r.registration_time,
    active: !!r.active,
    restriction: r.restriction,
    last_scan_time: r.last_scan_time,
    presence_status: r.presence_status,
    health_status: r.health_status,
    suspected_condition: r.suspected_condition,
    pregnant: Boolean(r.pregnant),
    days_pregnant: r.days_pregnant ?? 0,
    version: r.version ?? 1,
  };
}

function rowToScan(r: any): ScanEvent {
  return {
    scan_id: r.scan_id,
    goat_id: r.goat_id,
    tag_id: r.tag_id,
    time_scan: r.time_scan,
    rfid_reader_id: r.rfid_reader_id,
    location: r.location,
    rfid_detected: !!r.rfid_detected,
    temperature_c: r.temperature_c,
    temperature_quality: r.temperature_quality,
    image_quality_score: r.image_quality_score,
    scan_status: r.scan_status,
    presence_status: r.presence_status,
    health_status: r.health_status,
    suspected_condition: r.suspected_condition,
    confidence_scores: r.confidence_scores ? JSON.parse(r.confidence_scores) : null,
    famacha_score: r.famacha_score,
    model_version: r.model_version,
    requires_review: !!r.requires_review,
  };
}

function rowToAlert(r: any): Alert {
  return {
    alert_id: r.alert_id,
    goat_id: r.goat_id,
    alert_type: r.alert_type,
    severity: r.severity,
    created_at: r.created_at,
    message: r.message,
    reason: r.reason,
    recommended_action: r.recommended_action,
    acknowledged: !!r.acknowledged,
    resolved: !!r.resolved,
    resolved_at: r.resolved_at ?? null,
  };
}

function rowToAction(r: any): ActionItem {
  return {
    action_id: r.action_id,
    goat_id: r.goat_id,
    alert_id: r.alert_id,
    priority: r.priority,
    action: r.action,
    assigned_to: r.assigned_to,
    status: r.status,
    created_at: r.created_at,
    completed_at: r.completed_at,
    notes: r.notes,
  };
}
