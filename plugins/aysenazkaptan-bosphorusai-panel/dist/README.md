# Ayşenaz Kaptan - Bosphorus AI Forecaster Panel

**Developed by Ayşenaz Kaptan, Fall 2026** (Boğaziçi University — MIS 233.01 Advanced Web Development)

Interactive Grafana Panel plugin running **client-side Online Reservoir Computing (Echo State Network with Recursive Least Squares — ESN-RLS)** directly on incoming Grafana `DataFrame` time series:
- Learns temporal & multivariate dynamics live in browser TypeScript (`<1 ms` per update)
- Generates $k$-step ahead forecasts with adaptive prediction confidence bands
- Flags residual anomalies and benchmarks ESN-RLS live (RMSE & F1-score) against a classical EWMA/Z-Score baseline
- Supports hover crosshairs, click-to-inspect point diagnostics, zoom windowing, stream pause, and responsive layout
