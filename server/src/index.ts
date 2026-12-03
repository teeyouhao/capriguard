import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { WebSocketServer } from "ws";
import { createApp } from "./app.js";
import { Db } from "./db.js";
import { createClock } from "./clock.js";
import { EventBus } from "./events.js";
import { MiaEngine } from "./mia.js";
import { ScanOrchestrator } from "./orchestrator.js";
import { MockMLProvider, MockScanSource } from "./providers.js";
import { RuleBasedSupervisorProvider } from "./supervisor.js";
import { IlmuClient, IlmuSupervisorProvider } from "./ilmu.js";
import { AuthService } from "./auth.js";
import { WeatherService } from "./weather.js";
import { validateDataset } from "./validation.js";
import type { FarmDataset } from "./types.js";

const PORT = parseInt(process.env.PORT ?? "4000", 10);
const DB_PATH = process.env.DB_PATH ?? "./data/capriguard.db";
const MOCK_DATA_PATH = process.env.MOCK_DATA_PATH ?? "./data/capriguard_mock_data.json";

function loadDataset(): FarmDataset {
  const raw = JSON.parse(fs.readFileSync(path.resolve(MOCK_DATA_PATH), "utf-8"));
  return validateDataset(raw);
}

const dataset = loadDataset();
const db = new Db(path.resolve(DB_PATH));
db.seed(dataset);
db.setReaderStatus("online");

const clock = createClock(process.env.CLOCK_MODE ?? "dataset", db.datasetGeneratedAt ?? dataset.metadata.generated_at);
const bus = new EventBus();

const mia = new MiaEngine(db, clock, {
  overdueAfterHours: parseFloat(process.env.OVERDUE_AFTER_HOURS ?? "8"),
  missingAfterHours: parseFloat(process.env.MISSING_AFTER_HOURS ?? "12"),
}, bus);

const mlProvider =
  process.env.ML_PROVIDER === "http"
    ? new (await import("./providers.js")).HttpMLProvider(process.env.ML_API_URL ?? "", process.env.ML_API_KEY ?? "")
    : new MockMLProvider((goatId) =>
        db.listPredictionsForGoat(goatId, 1).map((p) => ({
          scan_id: p.scan_id,
          predicted_condition: p.predicted_condition === "healthy" ? ("none" as const) : p.predicted_condition,
          confidence_scores: p.confidence_scores,
          famacha_score: p.famacha_score,
          image_quality_score: p.image_quality_score,
          requires_review: p.requires_review,
          model_version: p.model_version,
        }))
      );

const orchestrator = new ScanOrchestrator(db, clock, mlProvider, bus, {
  lowConfidenceThreshold: parseFloat(process.env.LOW_CONFIDENCE_THRESHOLD ?? "0.55"),
});

// Initial MIA evaluation at startup (safe under DatasetClock: timestamps match).
mia.evaluateAll();

// ---- Authentication: seed users from env on startup ----
// No credentials live in the repository; provide them via .env (see .env.example).
const authService = new AuthService(db);
const adminUser = process.env.ADMIN_USERNAME;
const adminPassword = process.env.ADMIN_PASSWORD;
if (adminUser && adminPassword && !db.findUserByUsername(adminUser)) {
  authService.createUser(adminUser, adminPassword, "owner");
  console.log(`Seeded admin user "${adminUser}" (role: owner) from environment`);
}
const supervisorUser = process.env.SUPERVISOR_USERNAME;
const supervisorPassword = process.env.SUPERVISOR_PASSWORD;
if (supervisorUser && supervisorPassword && !db.findUserByUsername(supervisorUser)) {
  authService.createUser(supervisorUser, supervisorPassword, "supervisor");
  console.log(`Seeded supervisor user "${supervisorUser}" (role: supervisor) from environment`);
}
const viewerUser = process.env.VIEWER_USERNAME;
const viewerPassword = process.env.VIEWER_PASSWORD;
if (viewerUser && viewerPassword && !db.findUserByUsername(viewerUser)) {
  authService.createUser(viewerUser, viewerPassword, "viewer");
  console.log(`Seeded viewer user "${viewerUser}" (role: viewer) from environment`);
}

const ilmuClient = new IlmuClient();
const supervisorProvider = new IlmuSupervisorProvider(ilmuClient, new RuleBasedSupervisorProvider());

const app = createApp({
  db,
  clock,
  bus,
  mia,
  orchestrator,
  supervisor: supervisorProvider,
  ilmu: ilmuClient,
  scanSource: new MockScanSource(() => db.listGoats()[0]?.tag_id ?? "RFID-0001"),
  lowConfidenceThreshold: parseFloat(process.env.LOW_CONFIDENCE_THRESHOLD ?? "0.55"),
  auth: authService,
  weather: new WeatherService(),
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });
bus.on("event", (evt) => {
  const msg = JSON.stringify(evt);
  for (const client of wss.clients) if (client.readyState === 1) client.send(msg);
});

// Periodic MIA evaluation (every 5 min); no-op under DatasetClock.
setInterval(() => mia.evaluateAll(), 5 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log(`CapriGuard API listening on http://localhost:${PORT}`);
  console.log(`Clock mode: ${process.env.CLOCK_MODE ?? "dataset"} | reference: ${clock.now().toISOString()}`);
});
