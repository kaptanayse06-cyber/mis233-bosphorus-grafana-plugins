# Ayşenaz Kaptan - Bosphorus Telemetry Data Source

**Developed by Ayşenaz Kaptan, Fall 2026** (Boğaziçi University — MIS 233.01 Advanced Web Development)

Custom Grafana Data Source plugin supporting:
- **Live WebSocket Streaming** (`ws://localhost:4000/ws`) via RxJS `Observable<DataQueryResponse>`
- **REST JSON & CSV Endpoints** (`/api/telemetry` and `/api/telemetry.csv`)
- **Offline Mock Dataset Mode** for zero-network standalone testing
- **Time-Series & Table Format Conversion** and **Datasource Signal Operations** (Moving Average, EWMA, First Derivative, Z-Score Normalization)
- **Graceful Error Handling** for unreachable endpoints
