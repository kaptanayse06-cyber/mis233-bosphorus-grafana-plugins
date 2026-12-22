# 90-Second YouTube Demo Video Script & Moodle Submission Guide

**Author:** Ayşenaz Kaptan — Boğaziçi University, MIS 233.01 (Fall 2026)

---

## Part 1: 90-Second Demo Video Shot-by-Shot Script

Record your screen (e.g., macOS `Cmd + Shift + 5`) while speaking briefly over these 5 quick scenes:

1. **[0:00 – 0:15] Build, Tests & Docker Startup (Terminal)**
   - Show terminal in the project folder: run `npm test` (all 3 plugin test suites pass) and `docker compose ps` showing `bosphorus-grafana` and `bosphorus-telemetry-server` running.
2. **[0:15 – 0:35] Mandatory Requirement + Live WebSocket Dashboard (`http://localhost:3000`)**
   - Show the auto-loaded home dashboard: **"Bosphorus Telemetry & Client-Side AI Suite — Ayşenaz Kaptan"**.
   - Point out the **`Developed by Ayşenaz Kaptan, Fall 2026`** badge clearly visible inside both custom panels (`Bosphorus AI Forecaster` and `Correlation Matrix`) while live WebSocket ticks stream every second.
   - Point out the bottom-left panel running on Grafana's existing built-in **TestData** source (`Datasource usage` bonus) and the bottom-right table parsed from **REST CSV** with **EWMA smoothing** (`Datasource ops` bonus).
3. **[0:35 – 0:55] Client-Side ESN-RLS AI & Panel Interactivity**
   - Hover over the main AI chart to show live crosshair tooltips, click a red anomaly dot to lock the **Point Inspector**, switch between `Forecast`, `Decomposition`, and `Residuals` modes, and open **Edit Panel** on the right sidebar to tweak **AI Forecast Horizon** or **Color Theme** live.
   - Mention in one sentence: *"The panel runs an Online Echo State Network with Recursive Least Squares directly in browser TypeScript, achieving lower RMSE than the EWMA baseline in under 1 millisecond per tick."*
4. **[0:55 – 1:15] Custom Data Source Query Editor & Error Handling**
   - Inside **Edit Panel**, scroll down to the **Bosphorus Query Builder** (also showing **`Developed by Ayşenaz Kaptan, Fall 2026`**) and switch **Event / Anomaly Scenario** to `Micro-Seismic Swarm` or **Datasource Operation** to `Z-Score Standardized`.
   - Open **Connections → Data sources → Ayşenaz Kaptan - Bosphorus Telemetry**, click **Save & test** (green success banner), then briefly change port `4000` to `9999` and click **Save & test** to show graceful **Unreachable API** error handling (then change back to `4000`).
5. **[1:15 – 1:25] Additional Correlation Panel Wrap-Up**
   - Click cells in the **Correlation & Root-Cause Attribution** heatmap on the top right to show lead/lag discovery (`r(τ*)`) and sensor excursion attribution percentages.

Upload the video to YouTube (Unlisted or Public) and add the YouTube URL to your Moodle submission and `README.md` (`YouTube +1` bonus).

---

## Part 2: Moodle Submission Checklist

Per the Moodle assignment page, upload / include:
1. **Public GitHub Repository Link** (`GitHub +1` bonus)
2. **Plugin Folder(s)** (`plugins/aysenazkaptan-bosphorus-datasource`, `plugins/aysenazkaptan-bosphorusai-panel`, `plugins/aysenazkaptan-correlation-panel` — note: exclude `node_modules/` when zipping so the archive stays tiny, `< 1 MB`!)
3. **Screenshot** of the plugins running inside Grafana clearly showing **`Developed by Ayşenaz Kaptan, Fall 2026`** (`docs/screenshots/`)
4. **Demo Video** (file or YouTube link) + `README.md` + `provisioning/dashboards/bosphorus-dashboard.json`
