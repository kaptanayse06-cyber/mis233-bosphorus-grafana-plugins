import React, { useMemo, useRef, useState } from 'react';
import { DataFrame, PanelProps } from '@grafana/data';
import { AccentTheme, AIPanelOptions, PanelViewMode } from '../types';
import { extractSeriesFromFrames, runOnlineESNForecaster } from '../ai/esnRls';

interface Props extends PanelProps<AIPanelOptions> {}

const PALETTES: Record<AccentTheme, { primary: string; forecast: string; band: string; glow: string }> = {
  cyan: {
    primary: '#38BDF8',
    forecast: '#C084FC',
    band: 'rgba(56, 189, 248, 0.14)',
    glow: 'rgba(56, 189, 248, 0.25)',
  },
  emerald: {
    primary: '#34D399',
    forecast: '#38BDF8',
    band: 'rgba(52, 211, 153, 0.14)',
    glow: 'rgba(52, 211, 153, 0.25)',
  },
  amber: {
    primary: '#FBBF24',
    forecast: '#FB7185',
    band: 'rgba(251, 191, 36, 0.14)',
    glow: 'rgba(251, 191, 36, 0.25)',
  },
  rose: {
    primary: '#FB7185',
    forecast: '#38BDF8',
    band: 'rgba(251, 113, 133, 0.14)',
    glow: 'rgba(251, 113, 133, 0.25)',
  },
};

function formatClock(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export const BosphorusAIPanel: React.FC<Props> = ({ options, data, width, height }) => {
  const [selectedChannelIdx, setSelectedChannelIdx] = useState<number>(0);
  const [activeMode, setActiveMode] = useState<PanelViewMode | null>(null);
  const [windowLimit, setWindowLimit] = useState<number>(0); // 0 = all points
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [lockedIdx, setLockedIdx] = useState<number | null>(null);

  const frozenFramesRef = useRef<DataFrame[]>(data.series);
  if (!isPaused) {
    frozenFramesRef.current = data.series;
  }
  const activeFrames = isPaused ? frozenFramesRef.current : data.series;

  const palette = PALETTES[options.accentTheme || 'cyan'] || PALETTES.cyan;
  const viewMode: PanelViewMode = activeMode || options.viewMode || 'forecast';
  const creditDisplay =
    options.creditText && options.creditText.trim().length > 0
      ? options.creditText
      : 'Developed by Ayşenaz Kaptan, Fall 2026';

  const extracted = useMemo(() => extractSeriesFromFrames(activeFrames), [activeFrames]);

  const safeChannelIdx =
    extracted.channels.length > 0 ? Math.min(selectedChannelIdx, extracted.channels.length - 1) : 0;

  const sliced = useMemo(() => {
    if (windowLimit <= 0 || extracted.timestamps.length <= windowLimit) {
      return extracted;
    }
    const start = extracted.timestamps.length - windowLimit;
    return {
      timestamps: extracted.timestamps.slice(start),
      channels: extracted.channels.map((c) => ({ name: c.name, values: c.values.slice(start) })),
      groundTruthAnomalies: extracted.groundTruthAnomalies
        ? extracted.groundTruthAnomalies.slice(start)
        : null,
    };
  }, [extracted, windowLimit]);

  const analysis = useMemo(
    () =>
      runOnlineESNForecaster(
        sliced.timestamps,
        sliced.channels,
        safeChannelIdx,
        sliced.groundTruthAnomalies,
        {
          reservoirSize: options.reservoirSize || 20,
          forgettingFactor: options.forgettingFactor || 0.985,
          forecastHorizon: options.forecastHorizon || 8,
          anomalyThreshold: options.anomalyThreshold || 2.35,
        }
      ),
    [
      sliced,
      safeChannelIdx,
      options.reservoirSize,
      options.forgettingFactor,
      options.forecastHorizon,
      options.anomalyThreshold,
    ]
  );

  const isCompact = width < 520 || height < 290;
  const headerHeight = isCompact ? 62 : 76;
  const footerHeight = lockedIdx !== null ? 84 : 46;
  const svgWidth = Math.max(220, width - 20);
  const svgHeight = Math.max(115, height - headerHeight - footerHeight - 22);

  const padLeft = 48;
  const padRight = 18;
  const padTop = 14;
  const padBottom = 24;
  const plotW = Math.max(80, svgWidth - padLeft - padRight);
  const plotH = Math.max(55, svgHeight - padTop - padBottom);

  const N = sliced.timestamps.length;
  const H = viewMode === 'forecast' ? analysis.futureForecast.length : 0;
  const totalSlots = Math.max(2, N + H);
  const activeChannel = sliced.channels[safeChannelIdx];
  const actualValues = activeChannel?.values || [];

  // Compute Y scale domain based on active viewMode
  const yDomain = useMemo(() => {
    if (N === 0) {
      return { min: 0, max: 1 };
    }
    let vals: number[] = [];
    if (viewMode === 'residuals') {
      vals = [...analysis.residuals, ...analysis.baselineResiduals];
    } else if (viewMode === 'decomposition') {
      vals = [...actualValues, ...analysis.ewmaBaseline, ...analysis.residuals];
    } else {
      vals = [
        ...actualValues,
        ...analysis.oneStepPredictions,
        ...(options.showConfidenceBand !== false ? [...analysis.upperBand, ...analysis.lowerBand] : []),
        ...analysis.futureForecast.flatMap((f) =>
          options.showConfidenceBand !== false ? [f.predicted, f.upper, f.lower] : [f.predicted]
        ),
      ];
    }
    let minV = Math.min(...vals);
    let maxV = Math.max(...vals);
    if (!Number.isFinite(minV) || !Number.isFinite(maxV) || Math.abs(maxV - minV) < 1e-6) {
      minV = (minV || 0) - 1;
      maxV = (maxV || 0) + 1;
    }
    const margin = (maxV - minV) * 0.1;
    return { min: minV - margin, max: maxV + margin };
  }, [N, viewMode, actualValues, analysis, options.showConfidenceBand]);

  const xAt = (slotIdx: number): number =>
    padLeft + (slotIdx / Math.max(1, totalSlots - 1)) * plotW;

  const yAt = (val: number): number => {
    const ratio = (val - yDomain.min) / (yDomain.max - yDomain.min);
    return padTop + plotH - Math.max(0, Math.min(1, ratio)) * plotH;
  };

  const buildPolyline = (vals: number[], startSlot = 0): string =>
    vals.map((v, i) => `${xAt(startSlot + i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');

  const buildBandPolygon = (upper: number[], lower: number[], startSlot = 0): string => {
    if (upper.length === 0) return '';
    const topPts = upper.map((v, i) => `${xAt(startSlot + i).toFixed(1)},${yAt(v).toFixed(1)}`);
    const botPts = [...lower]
      .reverse()
      .map((v, revIdx) => {
        const origIdx = lower.length - 1 - revIdx;
        return `${xAt(startSlot + origIdx).toFixed(1)},${yAt(v).toFixed(1)}`;
      });
    return [...topPts, ...botPts].join(' ');
  };

  const inspectedIdx =
    lockedIdx !== null && lockedIdx < N
      ? lockedIdx
      : hoverIdx !== null && hoverIdx < N
      ? hoverIdx
      : null;

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (N === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left - padLeft;
    const slot = Math.round((relX / plotW) * (totalSlots - 1));
    if (slot >= 0 && slot < N) {
      setHoverIdx(slot);
    } else {
      setHoverIdx(null);
    }
  };

  const handleSvgClick = () => {
    if (hoverIdx !== null && hoverIdx < N) {
      setLockedIdx((prev) => (prev === hoverIdx ? null : hoverIdx));
    }
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yDomain.min + t * (yDomain.max - yDomain.min));

  return (
    <div
      style={{
        width,
        height,
        padding: '8px 10px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: 'linear-gradient(180deg, rgba(15,23,42,0.92) 0%, rgba(9,14,28,0.96) 100%)',
        color: '#E2E8F0',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        borderRadius: 6,
        overflow: 'hidden',
      }}
    >
      {/* Top Attribution & Controls Header */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                background: isPaused ? '#FBBF24' : palette.primary,
                boxShadow: `0 0 8px ${palette.primary}`,
                display: 'inline-block',
              }}
            />
            <span style={{ fontWeight: 700, fontSize: isCompact ? 12 : 13, letterSpacing: 0.2 }}>
              Bosphorus Online ESN-RLS Neural Forecaster
            </span>
            <span
              data-testid="author-credit-badge"
              style={{
                fontSize: 11,
                padding: '2px 8px',
                borderRadius: 12,
                background: 'rgba(56,189,248,0.16)',
                border: `1px solid ${palette.glow}`,
                color: '#BAE6FD',
                fontWeight: 600,
              }}
            >
              {creditDisplay}
            </span>
          </div>

          {/* Live AI Performance KPI Pills */}
          <div style={{ display: 'flex', gap: 6, fontSize: 11, flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '2px 7px',
                borderRadius: 4,
                background: 'rgba(30,41,59,0.85)',
                border: '1px solid rgba(148,163,184,0.25)',
              }}
              title="One-step Online ESN-RLS Root Mean Squared Error"
            >
              ESN RMSE: <strong>{analysis.esnRmse}</strong>
            </span>
            <span
              style={{
                padding: '2px 7px',
                borderRadius: 4,
                background:
                  analysis.rmseGainPct >= 0 ? 'rgba(16,185,129,0.16)' : 'rgba(245,158,11,0.16)',
                border: '1px solid rgba(52,211,153,0.3)',
                color: analysis.rmseGainPct >= 0 ? '#6EE7B7' : '#FCD34D',
              }}
            >
              vs EWMA: <strong>{analysis.rmseGainPct >= 0 ? `+${analysis.rmseGainPct}%` : `${analysis.rmseGainPct}%`}</strong>
            </span>
            {analysis.esnF1 !== null && (
              <span
                style={{
                  padding: '2px 7px',
                  borderRadius: 4,
                  background: 'rgba(168,85,247,0.18)',
                  border: '1px solid rgba(192,132,252,0.35)',
                  color: '#E9D5FF',
                }}
              >
                F1: <strong>{analysis.esnF1}</strong> (Base {analysis.baselineF1})
              </span>
            )}
            <span
              style={{
                padding: '2px 7px',
                borderRadius: 4,
                background:
                  analysis.anomalies.length > 0 ? 'rgba(244,63,94,0.18)' : 'rgba(30,41,59,0.85)',
                border: '1px solid rgba(244,63,94,0.35)',
                color: analysis.anomalies.length > 0 ? '#FDA4AF' : '#CBD5E1',
              }}
            >
              Anomalies: <strong>{analysis.anomalies.length}</strong>
            </span>
          </div>
        </div>

        {/* Interactive Toolbar: Channel Selector, Mode Switcher, Zoom Filter, Stream Pause */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
            {extracted.channels.map((ch, idx) => (
              <button
                key={ch.name}
                type="button"
                onClick={() => {
                  setSelectedChannelIdx(idx);
                  setLockedIdx(null);
                }}
                style={{
                  padding: '2px 8px',
                  fontSize: 11,
                  borderRadius: 4,
                  cursor: 'pointer',
                  border:
                    idx === safeChannelIdx
                      ? `1px solid ${palette.primary}`
                      : '1px solid rgba(148,163,184,0.25)',
                  background:
                    idx === safeChannelIdx ? 'rgba(56,189,248,0.2)' : 'rgba(15,23,42,0.7)',
                  color: idx === safeChannelIdx ? '#F8FAFC' : '#94A3B8',
                  fontWeight: idx === safeChannelIdx ? 600 : 400,
                }}
              >
                {ch.name}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            {(['forecast', 'decomposition', 'residuals'] as PanelViewMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setActiveMode(m)}
                style={{
                  padding: '2px 7px',
                  fontSize: 10.5,
                  borderRadius: 4,
                  cursor: 'pointer',
                  border:
                    viewMode === m
                      ? `1px solid ${palette.forecast}`
                      : '1px solid rgba(148,163,184,0.22)',
                  background: viewMode === m ? 'rgba(192,132,252,0.2)' : 'rgba(15,23,42,0.65)',
                  color: viewMode === m ? '#F3E8FF' : '#94A3B8',
                  textTransform: 'capitalize',
                }}
              >
                {m}
              </button>
            ))}

            <select
              aria-label="Zoom window"
              value={windowLimit}
              onChange={(e) => {
                setWindowLimit(Number(e.target.value));
                setLockedIdx(null);
              }}
              style={{
                padding: '2px 6px',
                fontSize: 10.5,
                borderRadius: 4,
                border: '1px solid rgba(148,163,184,0.3)',
                background: 'rgba(15,23,42,0.85)',
                color: '#E2E8F0',
              }}
            >
              <option value={0}>All ({extracted.timestamps.length})</option>
              <option value={45}>Zoom 45 pts</option>
              <option value={25}>Zoom 25 pts</option>
            </select>

            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              style={{
                padding: '2px 8px',
                fontSize: 10.5,
                borderRadius: 4,
                cursor: 'pointer',
                border: '1px solid rgba(148,163,184,0.3)',
                background: isPaused ? 'rgba(251,191,36,0.22)' : 'rgba(15,23,42,0.75)',
                color: isPaused ? '#FDE68A' : '#CBD5E1',
              }}
            >
              {isPaused ? 'Resume' : 'Pause'}
            </button>
          </div>
        </div>
      </div>

      {/* Main Interactive Responsive SVG Chart */}
      {N === 0 ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            color: '#94A3B8',
          }}
        >
          No numeric time-series returned by query. Connect Bosphorus Telemetry or TestData source.
        </div>
      ) : (
        <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
          <svg
            width={svgWidth}
            height={svgHeight}
            onMouseMove={handleSvgMouseMove}
            onMouseLeave={() => setHoverIdx(null)}
            onClick={handleSvgClick}
            style={{ cursor: 'crosshair', display: 'block', userSelect: 'none' }}
            data-testid="esn-forecast-svg"
          >
            {/* Horizontal grid lines & Y axis labels */}
            {yTicks.map((tickVal, idx) => {
              const y = yAt(tickVal);
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + plotW}
                    y2={y}
                    stroke="rgba(148,163,184,0.14)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3}
                    textAnchor="end"
                    fill="#94A3B8"
                    fontSize={10}
                  >
                    {tickVal.toFixed(2)}
                  </text>
                </g>
              );
            })}

            {/* Zero reference line in residual view */}
            {viewMode === 'residuals' && yDomain.min < 0 && yDomain.max > 0 && (
              <line
                x1={padLeft}
                y1={yAt(0)}
                x2={padLeft + plotW}
                y2={yAt(0)}
                stroke="rgba(226,232,240,0.35)"
                strokeWidth={1}
              />
            )}

            {/* Forecast Horizon Separator Line */}
            {viewMode === 'forecast' && H > 0 && (
              <g>
                <line
                  x1={xAt(N - 1)}
                  y1={padTop}
                  x2={xAt(N - 1)}
                  y2={padTop + plotH}
                  stroke="rgba(192,132,252,0.45)"
                  strokeDasharray="4 3"
                />
                <text
                  x={Math.min(padLeft + plotW - 58, xAt(N - 1) + 5)}
                  y={padTop + 11}
                  fill="#D8B4FE"
                  fontSize={9.5}
                >
                  +{H} Forecast
                </text>
              </g>
            )}

            {/* Mode 1: Neural Forecast + Confidence Band */}
            {viewMode === 'forecast' && (
              <>
                {options.showConfidenceBand !== false && (
                  <>
                    <polygon
                      points={buildBandPolygon(analysis.upperBand, analysis.lowerBand, 0)}
                      fill={palette.band}
                    />
                    {analysis.futureForecast.length > 0 && (
                      <polygon
                        points={buildBandPolygon(
                          [analysis.upperBand[N - 1], ...analysis.futureForecast.map((f) => f.upper)],
                          [analysis.lowerBand[N - 1], ...analysis.futureForecast.map((f) => f.lower)],
                          N - 1
                        )}
                        fill="rgba(192, 132, 252, 0.17)"
                      />
                    )}
                  </>
                )}

                {/* In-sample ESN one-step tracking line */}
                <polyline
                  fill="none"
                  stroke="rgba(226,232,240,0.5)"
                  strokeWidth={1.3}
                  strokeDasharray="3 3"
                  points={buildPolyline(analysis.oneStepPredictions, 0)}
                />

                {/* Observed telemetry curve */}
                <polyline
                  fill="none"
                  stroke={palette.primary}
                  strokeWidth={2.2}
                  points={buildPolyline(actualValues, 0)}
                />

                {/* Multi-step ESN future rollout trajectory */}
                {analysis.futureForecast.length > 0 && (
                  <polyline
                    fill="none"
                    stroke={palette.forecast}
                    strokeWidth={2.4}
                    strokeDasharray="5 3"
                    points={buildPolyline(
                      [actualValues[N - 1], ...analysis.futureForecast.map((f) => f.predicted)],
                      N - 1
                    )}
                  />
                )}

                {/* Anomaly markers */}
                {analysis.anomalies.map((anom) => (
                  <g
                    key={anom.index}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setLockedIdx((prev) => (prev === anom.index ? null : anom.index));
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <circle
                      cx={xAt(anom.index)}
                      cy={yAt(anom.actual)}
                      r={6.5}
                      fill="rgba(244,63,94,0.25)"
                    />
                    <circle
                      cx={xAt(anom.index)}
                      cy={yAt(anom.actual)}
                      r={3.8}
                      fill="#F43F5E"
                      stroke="#FFF1F2"
                      strokeWidth={1.2}
                    />
                  </g>
                ))}
              </>
            )}

            {/* Mode 2: Signal Decomposition (Observed vs EWMA Trend vs Detrended Residual) */}
            {viewMode === 'decomposition' && (
              <>
                <polyline
                  fill="none"
                  stroke={palette.primary}
                  strokeWidth={2}
                  points={buildPolyline(actualValues, 0)}
                />
                <polyline
                  fill="none"
                  stroke="#FBBF24"
                  strokeWidth={2}
                  points={buildPolyline(analysis.ewmaBaseline, 0)}
                />
                <polyline
                  fill="none"
                  stroke="#A855F7"
                  strokeWidth={1.5}
                  strokeDasharray="3 2"
                  points={buildPolyline(analysis.residuals, 0)}
                />
              </>
            )}

            {/* Mode 3: ESN-RLS Residual Error vs Classical Baseline Error */}
            {viewMode === 'residuals' && (
              <>
                <polyline
                  fill="none"
                  stroke="rgba(148,163,184,0.65)"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                  points={buildPolyline(analysis.baselineResiduals, 0)}
                />
                <polyline
                  fill="none"
                  stroke={palette.primary}
                  strokeWidth={2.1}
                  points={buildPolyline(analysis.residuals, 0)}
                />
              </>
            )}

            {/* Hover / Locked Crosshair */}
            {inspectedIdx !== null && inspectedIdx < N && (
              <g>
                <line
                  x1={xAt(inspectedIdx)}
                  y1={padTop}
                  x2={xAt(inspectedIdx)}
                  y2={padTop + plotH}
                  stroke="rgba(248,250,252,0.55)"
                  strokeWidth={1}
                />
                <circle
                  cx={xAt(inspectedIdx)}
                  cy={yAt(
                    viewMode === 'residuals'
                      ? analysis.residuals[inspectedIdx]
                      : actualValues[inspectedIdx]
                  )}
                  r={4.5}
                  fill={palette.primary}
                  stroke="#0F172A"
                  strokeWidth={1.5}
                />
              </g>
            )}

            {/* X Axis Time Labels */}
            {[0, Math.floor((N - 1) / 2), N - 1]
              .filter((v, idx, arr) => v >= 0 && arr.indexOf(v) === idx)
              .map((idx) => (
                <text
                  key={idx}
                  x={xAt(idx)}
                  y={svgHeight - 6}
                  textAnchor={idx === 0 ? 'start' : idx === N - 1 && H === 0 ? 'end' : 'middle'}
                  fill="#94A3B8"
                  fontSize={10}
                >
                  {formatClock(sliced.timestamps[idx])}
                </text>
              ))}
          </svg>

          {/* Floating Hover Tooltip */}
          {hoverIdx !== null && hoverIdx < N && lockedIdx === null && (
            <div
              style={{
                position: 'absolute',
                top: 8,
                right: 14,
                padding: '6px 10px',
                borderRadius: 6,
                background: 'rgba(15,23,42,0.92)',
                border: '1px solid rgba(148,163,184,0.35)',
                fontSize: 11,
                pointerEvents: 'none',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              }}
            >
              <div style={{ fontWeight: 700, color: '#F8FAFC', marginBottom: 2 }}>
                {formatClock(sliced.timestamps[hoverIdx])} (Click to lock)
              </div>
              <div>
                Observed: <strong>{actualValues[hoverIdx]?.toFixed(3)}</strong> | ESN Pred:{' '}
                <strong>{analysis.oneStepPredictions[hoverIdx]?.toFixed(3)}</strong>
              </div>
              <div>
                Residual: <strong>{analysis.residuals[hoverIdx]?.toFixed(3)}</strong> | EWMA:{' '}
                <strong>{analysis.ewmaBaseline[hoverIdx]?.toFixed(3)}</strong>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom AI Diagnostic Insight Bar or Locked Point Inspector */}
      {lockedIdx !== null && lockedIdx < N ? (
        <div
          data-testid="locked-point-inspector"
          style={{
            padding: '6px 10px',
            borderRadius: 5,
            background: 'rgba(30,41,59,0.92)',
            border: `1px solid ${palette.primary}`,
            fontSize: 11,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div>
            <strong>Locked Tick #{lockedIdx} ({formatClock(sliced.timestamps[lockedIdx])}):</strong>{' '}
            Observed = <code>{actualValues[lockedIdx]?.toFixed(3)}</code>, ESN-RLS Expected ={' '}
            <code>{analysis.oneStepPredictions[lockedIdx]?.toFixed(3)}</code>, Innovation Error ={' '}
            <code>{analysis.residuals[lockedIdx]?.toFixed(3)}</code>
            {sliced.channels.length > 1 && (
              <span style={{ marginLeft: 8, opacity: 0.85 }}>
                | Context:{' '}
                {sliced.channels
                  .slice(0, 3)
                  .map((c) => `${c.name.split(' ')[0]}=${c.values[lockedIdx]?.toFixed(2)}`)
                  .join(', ')}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setLockedIdx(null)}
            style={{
              padding: '2px 8px',
              fontSize: 10.5,
              borderRadius: 4,
              border: '1px solid rgba(148,163,184,0.4)',
              background: 'transparent',
              color: '#E2E8F0',
              cursor: 'pointer',
            }}
          >
            Clear
          </button>
        </div>
      ) : (
        <div
          style={{
            padding: '5px 10px',
            borderRadius: 5,
            background: 'rgba(15,23,42,0.78)',
            border: '1px solid rgba(148,163,184,0.2)',
            fontSize: 11,
            color: '#CBD5E1',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
          title={analysis.insightSummary}
        >
          <strong style={{ color: palette.primary }}>Client-Side AI Analysis:</strong>{' '}
          {analysis.insightSummary}
        </div>
      )}
    </div>
  );
};
