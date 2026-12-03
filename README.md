# CapriGuard — Spatial Livestock Intelligence for Malaysian Goat Farms

**CapriGuard** is an AI and IoT livestock monitoring platform—**built with ILMUcode**—that turns a physical Smart Feeding Trough (RFID + thermal sensor + camera) into a live **Three.js 3D digital twin** powered by **YTL ILMU Vision (`ilmu-vision-v1.3`)** and **ILMU GLM (`ilmu-glm-5.3-flash`)**. It solves silent herd losses from *Haemonchus* anaemia, Orf, pneumonia fever, and night theft on smallholder farms in Malaysia, where **90.7% of mutton is imported** (DOSM 2025) and piloted across **300+ Jamnapari and Blackberry goats in Jitra, Kedah**.

[![Built with ILMUcode](https://img.shields.io/badge/Built%20with-ILMUcode-0f5132?style=flat-square)](https://hackathon.ilmu.ai)
[![ILMU Vision v1.3](https://img.shields.io/badge/AI%20Vision-ilmu--vision--v1.3-16a34a?style=flat-square)](#ilmu-ai-integration)
[![ILMU GLM-5.3-Flash](https://img.shields.io/badge/AI%20Supervisor-ilmu--glm--5.3--flash-2563eb?style=flat-square)](#ilmu-ai-integration)
[![Tests](https://img.shields.io/badge/Tests-57%2F57%20Passing-22c55e?style=flat-square)](#quick-start)

---

## Judge Quick-Start (Zero Friction)

1. Open the **Live URL** and click **"Launch Live 3D Command (Judge Pass)"** (`POST /api/auth/judge-pass`)—no manual password required.
2. Click **"Smart Trough & ILMU Vision"** (bottom-left dock) to:
   - **Trigger Smart Trough Scan**: Watch `1. RFID Reader → 2. Thermal Sensor → 3. ILMU Vision` stream via WebSocket into the 3D farm, fly the camera to the goat, and play differentiated real goat audio.
   - **Test `ilmu-vision-v1.3`**: Upload any goat photo or test built-in Jitra pilot samples for live FAMACHA & Orf screening.
3. Click the **3D Farm Supervisor** (or chat icon) to ask questions in **English**, **Bahasa Melayu**, or **中文** with visible reasoning traces from `ilmu-glm-5.3-flash`.
4. Open **Insights** to inspect the **24h RFID Scan Presence Ring**, unified **Goats** matrix (with breed gradient icons, **Pregnant Only** filter, and wind-blow-out profile drawer), **Goat Control Center** (150-day Gestation AI & **1-Week Pre-Kidding Alert**), and **PDPA-Safe Real User Field Check-in**.

---

## Judging Rubric Alignment (Section 10.1)

| Criterion (Weight) | How CapriGuard Delivers | Verifiable Evidence |
| :--- | :--- | :--- |
| **Working Product (40%)** | Full-stack React 18 + Three.js + Express + SQLite + WebSocket platform, 1-click Judge Pass, live Kedah weather, 57/57 passing tests. | [server/src/app.ts](server/src/app.ts), [client/src/tabs/FarmTab.tsx](client/src/tabs/FarmTab.tsx) |
| **Real-World Usefulness (30%)** | Solves Malaysia's 90.7% mutton import gap; built for a 300+ goat pilot in Jitra, Kedah; includes PDPA-safe mobile Field Check-in for real farmers. | [HerdVisualsAndProof.tsx](client/src/components/HerdVisualsAndProof.tsx), [Field Pilot Wiki](docs/wiki/Field-Pilot-and-Real-User-Proof.md) |
| **Creativity (20%)** | Replaces flat CRUD tables with a 3D spatial twin, hardware-to-twin scan beams, mood-mapped real goat audio, and dual-model ILMU reasoning. | [HardwareDemoPanel.tsx](client/src/components/HardwareDemoPanel.tsx), [ilmu.ts](server/src/ilmu.ts) |
| **Demo & Presentation (10%)** | Cinematic Ken Burns entry, 1-click Judge Sandbox, animated SVG telemetry rings, EN/BM/ZH bilingual output. | [LoginPage.tsx](client/src/auth/LoginPage.tsx), [Wiki Home](docs/wiki/Home.md) |

---

## System Architecture

```mermaid
flowchart LR
  H["Smart Trough Hardware<br/>RFID + Thermal + Camera"] -->|POST /api/scans/ingest| API["Express + SQLite + WebSocket"]
  CAM["Goat Photo / Pilot Sample"] -->|POST /api/vision/screen| VIS["ILMU Vision v1.3"]
  VIS --> API
  API -->|Live WS Events| TWIN["Three.js 3D Farm Digital Twin"]
  API -->|Grounded 30-Goat Telemetry| AI["ILMU GLM-5.3-Flash<br/>EN / BM / ZH Supervisor"]
  TWIN --> UI["Judge Pass · SVG Matrix · Real User Field Check-in"]
```

---

## Wiki & Deep-Dive Documentation

- **[Wiki Home — Judge Overview](docs/wiki/Home.md)**
- **[Architecture & Smart Trough Hardware](docs/wiki/Architecture-and-Hardware.md)**
- **[ILMU AI Integration (`ilmu-vision-v1.3` & `ilmu-glm-5.3-flash`)](docs/wiki/ILMU-AI-Integration.md)**
- **[Jitra, Kedah Field Pilot & Real User Proof](docs/wiki/Field-Pilot-and-Real-User-Proof.md)**
- **[FAQ & Judge Evaluation Guide](docs/wiki/FAQ-and-Judge-Guide.md)**

---

## Frequently Asked Questions (AEO)

### What problem does CapriGuard solve?
Malaysia imports **90.7% of its mutton** and **82.6% of its beef** (DOSM 2025). Smallholder goat farms lose animals to *Haemonchus* anaemia, contagious ecthyma (Orf), pneumonia fever, and night theft before symptoms are noticed manually. CapriGuard automates screening at the feeding trough.

### How does CapriGuard combine hardware and software?
Each goat wears a passive **RFID ear tag**. When it visits the **CapriGuard Smart Trough (`TROUGH-01`)**, the trough reads its tag, measures temperature with an **infrared thermal sensor** (normal `38.5–39.7 °C`; fever alert `>40.0 °C`), and captures eyelid/muzzle frames for **ILMU Vision (`ilmu-vision-v1.3`)** screening, streaming updates via WebSocket to the 3D digital twin.

### How does CapriGuard detect missing or stolen goats (MIA)?
Every RFID trough scan updates a goat's `last_scan_time`. If a goat is not scanned for **8 hours**, it is flagged `overdue`; after **12 hours**, the MIA engine raises a `missing` alert and moves its virtual marker outside the 3D pasture fence.

### How does CapriGuard use ILMUcode and ILMU models?
CapriGuard was built with **ILMUcode** and integrates two YTL ILMU models via the Anthropic-compatible API: **`ilmu-vision-v1.3`** for visual FAMACHA/Orf screening (`POST /api/vision/screen`) and **`ilmu-glm-5.3-flash`** for bilingual (English / Bahasa Melayu / Chinese) herd Q&A grounded strictly in live SQLite records, with deterministic fallback if offline.

### How does CapriGuard predict kidding and alert 1 week before?
Goats have a **150-day** gestation term (145–155 days normal). CapriGuard tracks `pregnant` and `days_pregnant` in SQLite, renders a visibly enlarged pregnant belly in the 3D farm, and automatically raises a **1-Week Pre-Kidding Alert** when `days_remaining <= 7` (`days_pregnant >= 143`), pairing `ilmu-glm-5.3-flash` with live trough temperatures (`POST /api/gestation/predict`) to generate a maternity preparation checklist.

### Is CapriGuard a veterinary diagnostic tool?
No. All AI outputs are **preliminary screening indicators**, not veterinary diagnoses. The farmer and a licensed veterinarian always make the final treatment decision.

---

## Quick Start

```bash
npm run install:all
cp .env.example server/.env   # Add ANTHROPIC_API_KEY (ILMU) and demo credentials
npm test                      # 57/57 server domain, supervisor, and API tests
npm run build                 # Builds server TypeScript + client Vite bundle
npm start                     # Serves full-stack app + API + WS on :4000
```
