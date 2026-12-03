# Architecture & Smart Trough Hardware

CapriGuard unifies physical trough sensors, an event-driven Node/SQLite backend, and a Three.js 3D farm twin into a single real-time command center.

## Hardware-to-Software Pipeline
1. **Passive RFID Ear Tag (`TROUGH-01`)**: Identifies the individual goat (`G001`–`G030`) as it approaches the feeding trough.
2. **Infrared Thermal Sensor**: Reads surface/core proxy temperature (`38.5–39.7 °C` normal; `>40.0 °C` fever alert).
3. **Eyelid & Muzzle Camera**: Captures frames for **ILMU Vision (`ilmu-vision-v1.3`)** to screen for FAMACHA pallor (anaemia) and lip lesions (Orf).
4. **MIA (Missing-In-Action) Engine**: Flags `overdue` after **8 hours** without a scan and `missing` after **12 hours**, moving the goat's virtual marker outside the 3D fence.

## 3D Spatial Twin & Soundscape
- **Health-Zone Pens**: Goats automatically group into Healthy Pastures (A/B/C/D), Fever Ward, Critical ICU, or Outside (MIA virtual marker).
- **Live Kedah Weather**: Synchronized with Open-Meteo telemetry for Kedah, Malaysia, with a Judge Sandbox override (`clear` / `rain` / `storm`).
- **Differentiated Bio-Acoustics**: Real goat audio recordings mapped to `healthy`, `overdue`, `sick`, and `critical` states.
