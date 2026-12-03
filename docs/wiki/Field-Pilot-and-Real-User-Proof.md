# Field Pilot & Real User Proof (30-Goat Workflow)

## Jitra, Kedah Pilot Context
CapriGuard is designed for real Malaysian smallholder conditions—specifically a **300+ goat breeding farm (Jamnapari & Blackberry breeds) in Jitra, Kedah**. In this web deployment, 30 goats (`G001`–`G030`) are modeled in real time so farmers and judges can inspect every animal individually.

## PDPA-Compliant Real User Field Check-in
To satisfy **Hackathon Section 8.1, 9.1(4), and 16** without collecting or exposing sensitive personal data:
1. Open the **Insights** tab on desktop or mobile.
2. Scroll to **Real User Field Check-in (30-Goat Pilot Log)**.
3. Select a goat (`G001`–`G030`), enter a non-PII alias (e.g., `Farmer A · Jitra`), choose the observed status, write a brief field note, and tick the **Section 16 Consent** box.
4. Submit (`POST /api/field/checkin`) to append a timestamped entry to the live audit feed—ready for screenshot and screen-recording verification.

> **Privacy Guarantee**: No national ID (IC), phone numbers, financial data, or medical PII are collected or displayed.
