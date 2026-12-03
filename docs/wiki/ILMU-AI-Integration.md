# ILMU AI Integration

CapriGuard integrates two YTL AI Labs ILMU models through the Anthropic-compatible Messages API (`https://api.ilmu.ai/anthropic/v1/messages`), keeping API keys strictly in server-side `.env` files.

## 1. `ilmu-vision-v1.3` — Visual Health Screening
- **Endpoint**: `POST /api/vision/screen` (implemented in `server/src/ilmu.ts`).
- **Input**: Base64 JPEG/PNG/WEBP image from the Smart Trough camera or operator upload.
- **Structured Output**:
  - `predicted_condition`: `none | anemia | orf | pneumonia_risk`
  - `famacha_score`: `1–5` (when eyelid/conjunctiva is visible)
  - `observations`: 2–4 concise visual screening notes
  - `requires_review`: boolean safety flag
  - `disclaimer`: *"AI visual screening (ILMU Vision) is not a veterinary diagnosis; consult a licensed veterinarian before treatment."*

## 2. `ilmu-glm-5.3-flash` — Grounded Herd Supervisor
- **Endpoint**: `POST /api/supervisor/chat` (SSE streaming).
- **Anti-Hallucination Guardrail**:
  1. Live 30-goat SQLite telemetry (`FarmContext`) is injected into the system context.
  2. Returned `relatedGoatIds` are validated against actual database IDs.
  3. Every answer includes a `reasoningTrace` showing how telemetry was queried.
  4. If the API is unreachable or rate-limited, `RuleBasedSupervisorProvider` takes over seamlessly in milliseconds.
- **Native Bilingual Support**: Responds in **English**, **Bahasa Melayu**, or **中文** based on operator preference.
