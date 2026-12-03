# FAQ & Judge Evaluation Guide

### Why did you build a 3D digital twin instead of a normal table?
Farm workers and smallholder owners in Malaysia often manage herds across multiple pens in Bahasa Melayu or English. A spatial 3D twin makes **where** a sick or missing goat is immediately obvious, and pairs naturally with Smart Trough sensor events.

### How can I verify that ILMU models are actually running?
1. Open **Smart Trough & ILMU Vision → ILMU Vision v1.3** and click **"Pilot Goat (Sick Flag)"** or upload a goat photo. The response card displays `Model: ilmu-vision-v1.3` and real visual observations.
2. Open the **3D Supervisor Chat** and ask a question. The top of the response bubble displays the `ilmu-glm-5.3-flash` badge and reasoning trace.

### What happens if the internet or external LLM API fails during live judging?
CapriGuard is built with **graceful deterministic fallback**: `RuleBasedSupervisorProvider` and local vision screening fallback ensure the 3D farm, WebSocket telemetry, and Q&A never crash during a live stage demo.

### How does the 1-Week Pre-Kidding Gestation AI work?
CapriGuard tracks caprine gestation against the standard **150-day** term (`G003` at day 98, `G009` at day 144). When a doe enters the **final 7 days** (`days_pregnant >= 143`), she receives a rose maternity halo in 3D (alongside an enlarged pregnant belly), triggers a **1-Week Pre-Kidding Alert** banner in the **Goat Control Center**, and can be analyzed via `POST /api/gestation/predict` (`ilmu-glm-5.3-flash`) for a practical maternity checklist.

### How is the repository structured for quick inspection?
- `client/src/tabs/FarmTab.tsx` — 3D Three.js scene, live weather, camera rig, Smart Trough dock
- `client/src/components/HardwareDemoPanel.tsx` — Hardware pipeline simulator + ILMU Vision Lab
- `client/src/components/HerdVisualsAndProof.tsx` — Animated SVG charts + 30-goat Real User check-in
- `server/src/ilmu.ts` — `IlmuClient` (`ilmu-vision-v1.3`) + `IlmuSupervisorProvider` (`ilmu-glm-5.3-flash`)
- `server/test/` — 57 automated domain, supervisor, and API tests (`npm test`)
