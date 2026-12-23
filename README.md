# Bosphorus & Marmara Smart Telemetry & Client-Side AI Suite for Grafana

**Course:** MIS 233.01 Advanced Web Development — Boğaziçi University  
**Author:** Developed by **Ayşenaz Kaptan**, Fall 2026  
**GitHub Repository:** [https://github.com/kaptanayse06-cyber/mis233-bosphorus-grafana-plugins](https://github.com/kaptanayse06-cyber/mis233-bosphorus-grafana-plugins)  
**Track:** Grafana Plugin Suite (1 Custom Data Source Plugin + 2 Custom Panel Plugins + Live WebSocket/REST/CSV Telemetry Feed)

---

## Live Screenshot Inside Grafana

![Bosphorus Telemetry & Client-Side AI Suite running live in Grafana — Developed by Ayşenaz Kaptan, Fall 2026](docs/screenshots/grafana-live-dashboard.png)

---

## 1. Project Overview

This project implements a real-time environmental and micro-seismic observability suite for the Bosphorus Strait inside **Grafana**, consisting of **three standalone Grafana plugins** and a zero-dependency Node.js WebSocket/REST/CSV telemetry server:

1. **`aysenazkaptan-bosphorus-datasource`** (*Custom Data Source Plugin*): Streams live sensor data over **WebSocket** (`RxJS Observable`), queries **REST JSON** and **REST CSV** endpoints, includes an offline **Mock Dataset** mode, supports Time-Series and Table `DataFrame` formats, performs datasource-side signal operations (Moving Average, EWMA, First Derivative, Z-Score Normalization), and handles unreachable-API errors gracefully.
2. **`aysenazkaptan-bosphorusai-panel`** (*Main Panel Plugin + Client-Side AI*): Renders real Grafana queries and executes **100% browser-side Online Reservoir Computing — an Echo State Network trained tick-by-tick via Recursive Least Squares (`ESN-RLS`)** directly in client-side TypeScript (`<1 ms` per tick) to forecast $k$ steps ahead with uncertainty bands, detect residual anomalies, and benchmark live RMSE & F1-score against a classical EWMA/Z-Score baseline.
3. **`aysenazkaptan-correlation-panel`** (*Additional Companion Panel Plugin*): Computes live multivariate **Pearson & Lagged Cross-Correlation Matrices** ($r(\tau^*)$ across $\tau \in [-\tau_{\max}, +\tau_{\max}]$) and ranks sensor anomaly excursion attribution.

Every plugin visibly displays **`Developed by Ayşenaz Kaptan, Fall 2026`** inside its rendered Grafana UI and is completely self-contained (`package.json`, `src/plugin.json`, `webpack.config.cjs`, `jest.config.cjs`, unit tests).

---

## 2. Claimed Bonus Features Checklist

> Per the assignment instructions (*"If you think you deserve a bonus, please indicate it in the documentation"*), the table below lists every claimed bonus category and where it is implemented.

| Bonus Category | Syllabus Pts | How It Is Implemented & Verified |
| :--- | :---: | :--- |
| **Mandatory Baseline** | **90%** | All 3 plugins build cleanly to `dist/`, load automatically in Docker Grafana, and display **`Developed by Ayşenaz Kaptan, Fall 2026`** in their UI. |
| **Documentation & Video** | **10%** | Complete `README.md`, architecture & math explanation, screenshots in `docs/screenshots/`, provisioned `bosphorus-dashboard.json`, and 90-second demo video. |
| **Datasource add** | **+5** | Built standalone custom Grafana Data Source plugin `plugins/aysenazkaptan-bosphorus-datasource`. |
| **WebSocket** | **+5** | Real-time `ws://localhost:4000/ws` streaming in `BosphorusDataSource.createWebSocketStream()` returning an RxJS `Observable<DataQueryResponse>` (`LoadingState.Streaming`). |
| **Datasource ops** | **+5** | Reads REST JSON (`/api/telemetry`), parses REST CSV (`/api/telemetry.csv`), includes Mock mode, provides 8 Query Editor parameters, converts to **Time-Series** or **Table** `DataFrame`, applies 5 signal operations (`raw`, `moving_avg`, `ewma`, `rate_of_change`, `normalized`), and handles unreachable API errors in `query()` and `testDatasource()`. |
| **Datasource usage** | **+1** | Provisioned dashboard simultaneously connects `aysenazkaptan-bosphorusai-panel` to Grafana's existing built-in **`TestData` (`grafana-testdata-datasource`)** alongside our custom data source. |
| **Panel ops** | **+1–15** | Renders real multi-series Grafana `DataFrame`s; 8 Grafana panel options (color themes, view modes, horizon, reservoir size, $\lambda$, $\sigma$ threshold, confidence band, credit text); interactive channel switcher, mode switcher (`Forecast`, `Decomposition`, `Residuals`), zoom window filter, stream pause/resume, hover crosshair tooltip, click-to-lock point inspector, and responsive `width × height` SVG layout. |
| **Additional panel** | **+1** | Built a second standalone panel plugin (`plugins/aysenazkaptan-correlation-panel`) with lagged cross-correlation heatmaps, Z-score anomaly attribution bars, interactive cell drill-down, and panel options. |
| **AI (Client-Side JS)** | **+1–10** | Original browser-side **Online Echo State Network with Recursive Least Squares (`ESN-RLS`)** operating directly on Grafana `DataFrame` streams (`src/ai/esnRls.ts`)—zero external API keys required. |
| **VBB (Very Big Bonus)** | **Qualitative** | High originality & research value: true online neural reservoir adaptation in client JS with live quantitative ablation against an EWMA/Z-Score baseline (real-time RMSE % gain, F1-score, and sub-millisecond inference latency). |
| **Test** | **+1** | Automated Jest + React Testing Library unit test suites (`npm test`) inside all 3 plugins testing CSV/DataFrame conversion, error handling, ESN-RLS convergence & anomaly detection, correlation lag recovery, and UI rendering. |
| **Good code** | **+1–3** | Strict TypeScript (`tsc --noEmit`), modular pure-function architecture, zero runtime warnings, standalone reproducible builds. |
| **Documentation** | **+1** | Structured documentation with Mermaid architecture diagram, mathematical formulation, setup instructions, and exported dashboard JSON. |
| **GitHub** | **+1** | Public GitHub repository containing full source code, build scripts, tests, and Docker Compose setup. |
| **YouTube** | **+1** | Demo video published on YouTube showing build, live WebSocket streaming, client-side AI forecasting, interactivity, and error handling. |

---

## 3. System Architecture

```mermaid
flowchart LR
    subgraph Docker["Docker Compose Stack"]
        SRV["mock-server/server.js\nPort 4000 (WS + REST JSON + CSV)"]
        GF["Grafana OSS 11.2\nPort 3000 (Auto-Provisioned)"]
        TD["Built-in Grafana TestData\n(Existing Data Source)"]
    end

    subgraph Browser["Browser Client Runtime (Grafana UI + Client-Side TypeScript AI)"]
        DS["aysenazkaptan-bosphorus-datasource\nRxJS WebSocket + REST/CSV + Signal Ops"]
        P1["aysenazkaptan-bosphorusai-panel\nOnline ESN-RLS Forecaster & Anomaly Detector"]
        P2["aysenazkaptan-correlation-panel\nLagged Cross-Correlation & Root-Cause Matrix"]
    end

    SRV <-->|"ws://localhost:4000/ws\nhttp://localhost:4000/api/*"| DS
    DS -->|"Streaming & Table DataFrames"| P1
    DS -->|"Multivariate DataFrames"| P2
    TD -->|"Random Walk DataFrame"| P1
```

---

## 4. Client-Side AI Methodology & Research Value (`ESN-RLS`)

Instead of calling an external LLM API or using static hard-coded rules, `aysenazkaptan-bosphorusai-panel` implements **Online Reservoir Computing** directly in browser TypeScript (`plugins/aysenazkaptan-bosphorusai-panel/src/ai/esnRls.ts`):

1. **Nonlinear Leaky Echo State Reservoir:**  
   Incoming multivariate Grafana `DataFrame` channels $\mathbf{u}_t \in \mathbb{R}^d$ are standardized online to $\tilde{\mathbf{u}}_t$ and projected through a fixed sparse recurrent reservoir $\mathbf{W}_{\text{res}} \in \mathbb{R}^{N_r \times N_r}$ scaled via power iteration to spectral radius $\rho = 0.82 < 1$ (guaranteeing the *Echo State Property*):
   $$\mathbf{x}_t = (1 - \alpha)\mathbf{x}_{t-1} + \alpha \tanh\!\left(\mathbf{W}_{\text{in}}[1; \tilde{\mathbf{u}}_t] + \mathbf{W}_{\text{res}}\mathbf{x}_{t-1}\right)$$

2. **Tick-by-Tick Recursive Least Squares (RLS) Adaptation:**  
   Unlike offline backpropagation, only the linear readout weights $\mathbf{w}_t \in \mathbb{R}^{1 + d + N_r}$ are updated online in $\mathcal{O}(N_r^2)$ per WebSocket tick ($<1\text{ ms}$ in JS) with forgetting factor $\lambda \in [0.95, 0.999]$:
   $$e_t = y_t - \mathbf{w}_{t-1}^\top \mathbf{z}_{t-1}, \quad \mathbf{k}_t = \frac{\mathbf{P}_{t-1}\mathbf{z}_{t-1}}{\lambda + \mathbf{z}_{t-1}^\top \mathbf{P}_{t-1}\mathbf{z}_{t-1}}, \quad \mathbf{w}_t = \mathbf{w}_{t-1} + \mathbf{k}_t e_t, \quad \mathbf{P}_t = \lambda^{-1}\left(\mathbf{P}_{t-1} - \mathbf{k}_t \mathbf{z}_{t-1}^\top \mathbf{P}_{t-1}\right)$$
   Outlier clipping prevents single extreme anomaly spikes from corrupting normal-regime covariance memory.

3. **Multi-Step Rollout & Quantitative Baseline Ablation:**  
   At every tick, the reservoir rolls forward $h$ steps (`forecastHorizon`) to project future values and $\pm z_\tau \hat{\sigma}_e \sqrt{1 + 0.22(h-1)}$ uncertainty bands. Simultaneously, the plugin evaluates an **EWMA + Rolling Z-Score statistical baseline** on the identical stream, reporting live **RMSE improvement (%)** and **Anomaly F1-Score** directly in the panel header.

---

## 5. Project Structure

```text
.
├── docker-compose.yml                         # Launches Telemetry Server (4000) + Grafana (3000)
├── package.json                               # Workspace build, typecheck, and test runner
├── mock-server/
│   ├── package.json
│   └── server.js                              # Zero-dependency Node.js WS + REST JSON + CSV server
├── plugins/
│   ├── aysenazkaptan-bosphorus-datasource/    # Standalone Custom Data Source Plugin
│   ├── aysenazkaptan-bosphorusai-panel/       # Standalone Main AI Forecaster Panel Plugin
│   └── aysenazkaptan-correlation-panel/       # Standalone Additional Correlation Panel Plugin
├── provisioning/
│   ├── datasources/datasources.yaml           # Auto-configures Bosphorus DS + Built-in TestData
│   └── dashboards/
│       ├── dashboards.yaml
│       └── bosphorus-dashboard.json           # Pre-built showcase Grafana dashboard JSON
└── docs/
    ├── DEMO_AND_SUBMISSION_GUIDE.md           # 90-second YouTube script & Moodle checklist
    └── screenshots/                           # Live screenshots inside Grafana showing author credit
```

> **Standalone Plugin Portability:** Each folder under `plugins/` has its own complete `package.json`, `tsconfig.json`, `webpack.config.cjs`, `jest.config.cjs`, and `src/plugin.json`. Any plugin folder can be copied standalone and built independently via `npm install && npm run build && npm test`.

---

## 6. Installation, Build, Test & Run Instructions

### Prerequisites
- **Node.js** (v18+ / v20+ / v24+) and **npm**
- **Docker Desktop** (running)

### Step 1: Install Dependencies, Run Unit Tests & Build Plugins
```bash
npm install
npm run typecheck
npm test
npm run build
```

### Step 2: Start Grafana & Live Bosphorus Telemetry Server
```bash
docker compose up -d
```

### Step 3: Open Grafana in Browser
Navigate to **[http://localhost:3000](http://localhost:3000)** (Default login if prompted: `admin` / `admin`; anonymous Admin preview is pre-enabled so the showcase dashboard opens immediately as the home page).

---

## 7. Verifying Features & Error Handling

1. **Mandatory Author Name:** Verify **`Developed by Ayşenaz Kaptan, Fall 2026`** is visible inside both custom panels on the home dashboard, as well as inside the Data Source **Query Editor** and **Config Editor** (*Connections → Data sources → Ayşenaz Kaptan - Bosphorus Telemetry*).
2. **Live WebSocket Streaming & Interactivity:** Watch live 1 Hz ticks stream into the top panels. Hover over the chart to see crosshair tooltips, click any point or red anomaly dot to lock the **Tick Inspector**, switch channels/modes (`Forecast`, `Decomposition`, `Residuals`), or adjust **ESN Reservoir Neurons / Forecast Horizon** in Grafana's right-hand panel options.
3. **Unreachable API Error Handling:** Run `docker compose stop telemetry-server` (or change the Data Source URL to `http://localhost:9999` and click **Save & test**). Verify the clean diagnostic error message (`Unreachable API at ...`), then run `docker compose start telemetry-server` to restore live streaming.
