import React, { useMemo, useState } from 'react';
import { PanelProps } from '@grafana/data';
import { CorrelationPanelOptions, HeatmapPalette } from '../types';
import {
  computeCorrelationMatrix,
  computeSensorAttribution,
  extractNumericChannels,
} from '../analytics';

interface Props extends PanelProps<CorrelationPanelOptions> {}

function cellBackground(r: number, palette: HeatmapPalette): string {
  const intensity = Math.min(1, Math.abs(r));
  const alpha = (0.14 + 0.68 * intensity).toFixed(2);

  if (palette === 'emerald') {
    return r >= 0
      ? `rgba(16, 185, 129, ${alpha})`
      : `rgba(244, 63, 94, ${alpha})`;
  }
  if (palette === 'diverging') {
    return r >= 0
      ? `rgba(99, 102, 241, ${alpha})`
      : `rgba(245, 158, 11, ${alpha})`;
  }
  return r >= 0
    ? `rgba(56, 189, 248, ${alpha})`
    : `rgba(251, 113, 133, ${alpha})`;
}

export const CorrelationPanel: React.FC<Props> = ({ options, data, width, height }) => {
  const [selectedPair, setSelectedPair] = useState<{ row: number; col: number } | null>(null);
  const [usePeakLag, setUsePeakLag] = useState<boolean>(true);

  const creditDisplay =
    options.creditText && options.creditText.trim().length > 0
      ? options.creditText
      : 'Developed by Ayşenaz Kaptan, Fall 2026';

  const channels = useMemo(() => extractNumericChannels(data.series), [data.series]);
  const matrix = useMemo(
    () => computeCorrelationMatrix(channels, options.maxLag ?? 4),
    [channels, options.maxLag]
  );
  const attribution = useMemo(() => computeSensorAttribution(channels), [channels]);

  const sideBySide = width >= 540;
  const activePair =
    selectedPair &&
    selectedPair.row < channels.length &&
    selectedPair.col < channels.length
      ? matrix[selectedPair.row][selectedPair.col]
      : channels.length >= 2
      ? matrix[0][1]
      : null;

  return (
    <div
      style={{
        width,
        height,
        padding: '8px 10px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        background: 'linear-gradient(180deg, rgba(15,23,42,0.92) 0%, rgba(9,14,28,0.96) 100%)',
        color: '#E2E8F0',
        fontFamily: 'Inter, system-ui, sans-serif',
        borderRadius: 6,
        overflow: 'hidden',
      }}
    >
      {/* Header with Mandatory Author Credit */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: 12.5 }}>
            Multivariate Correlation &amp; Root-Cause Attribution
          </span>
          <span
            data-testid="correlation-author-badge"
            style={{
              fontSize: 11,
              padding: '2px 8px',
              borderRadius: 12,
              background: 'rgba(56,189,248,0.16)',
              border: '1px solid rgba(56,189,248,0.32)',
              color: '#BAE6FD',
              fontWeight: 600,
            }}
          >
            {creditDisplay}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setUsePeakLag((v) => !v)}
          style={{
            padding: '2px 8px',
            fontSize: 10.5,
            borderRadius: 4,
            cursor: 'pointer',
            border: '1px solid rgba(56,189,248,0.35)',
            background: usePeakLag ? 'rgba(56,189,248,0.2)' : 'rgba(15,23,42,0.7)',
            color: '#E2E8F0',
          }}
        >
          {usePeakLag ? `Mode: Peak Lagged r(τ*)` : 'Mode: Instantaneous r(0)'}
        </button>
      </div>

      {channels.length < 2 ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 12.5,
            color: '#94A3B8',
          }}
        >
          Select a multivariate query (2+ numeric series) to compute cross-correlations.
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: sideBySide ? 'row' : 'column',
            gap: 12,
            minHeight: 0,
            overflow: 'auto',
          }}
        >
          {/* Correlation Matrix Grid */}
          <div style={{ flex: 1.25, display: 'flex', flexDirection: 'column', justifyContent: 'flex-start' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `86px repeat(${channels.length}, minmax(38px, 1fr))`,
                gap: 3,
                alignItems: 'center',
              }}
            >
              <div />
              {channels.map((ch) => (
                <div
                  key={`col-${ch.name}`}
                  style={{
                    fontSize: 10,
                    color: '#94A3B8',
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={ch.name}
                >
                  {ch.shortName.slice(0, 8)}
                </div>
              ))}

              {matrix.map((row, rIdx) => (
                <React.Fragment key={`row-${channels[rIdx].name}`}>
                  <div
                    style={{
                      fontSize: 10.5,
                      color: '#CBD5E1',
                      paddingRight: 4,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={channels[rIdx].name}
                  >
                    {channels[rIdx].shortName}
                  </div>
                  {row.map((cell, cIdx) => {
                    const val = usePeakLag ? cell.peakR : cell.rZero;
                    const isSelected =
                      activePair?.rowIdx === rIdx && activePair?.colIdx === cIdx;
                    return (
                      <button
                        key={`cell-${rIdx}-${cIdx}`}
                        type="button"
                        data-testid={`corr-cell-${rIdx}-${cIdx}`}
                        onClick={() => setSelectedPair({ row: rIdx, col: cIdx })}
                        title={`${channels[rIdx].name} vs ${channels[cIdx].name}: r(0)=${cell.rZero}, peak r=${cell.peakR} at lag=${cell.optimalLag}`}
                        style={{
                          height: 28,
                          borderRadius: 4,
                          border: isSelected
                            ? '1.5px solid #F8FAFC'
                            : '1px solid rgba(148,163,184,0.18)',
                          background: cellBackground(val, options.colorPalette || 'ocean'),
                          color: '#F8FAFC',
                          fontSize: 10.5,
                          fontWeight: isSelected ? 700 : 500,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        {options.showCellValues !== false ? val.toFixed(2) : ''}
                      </button>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* Right / Bottom Attribution Ranking Bars */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 5,
              padding: '6px 8px',
              borderRadius: 5,
              background: 'rgba(15,23,42,0.65)',
              border: '1px solid rgba(148,163,184,0.18)',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: '#BAE6FD', marginBottom: 2 }}>
              Anomaly Excursion Attribution (Recent Z-Share)
            </div>
            {attribution.map((item, idx) => (
              <div key={item.name} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
                  <span>
                    {idx === 0 ? '★ ' : ''}
                    {item.shortName}
                  </span>
                  <span>
                    <strong>{item.sharePct}%</strong> ({item.zMagnitude}σ)
                  </span>
                </div>
                <div
                  style={{
                    height: 5,
                    borderRadius: 3,
                    background: 'rgba(51,65,85,0.75)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.min(100, item.sharePct)}%`,
                      height: '100%',
                      background: idx === 0 ? '#F43F5E' : '#38BDF8',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selected Cell Drill-Down Footer */}
      {activePair && channels[activePair.rowIdx] && channels[activePair.colIdx] && (
        <div
          data-testid="pair-drilldown-bar"
          style={{
            padding: '5px 10px',
            borderRadius: 5,
            background: 'rgba(30,41,59,0.78)',
            border: '1px solid rgba(148,163,184,0.22)',
            fontSize: 11,
            color: '#CBD5E1',
          }}
        >
          <strong>
            {channels[activePair.rowIdx].shortName} ↔ {channels[activePair.colIdx].shortName}:
          </strong>{' '}
          Instantaneous <code>r(0) = {activePair.rZero}</code> | Peak Lagged{' '}
          <code>r(τ*={activePair.optimalLag}) = {activePair.peakR}</code>{' '}
          {activePair.optimalLag !== 0
            ? `(${channels[activePair.rowIdx].shortName} ${
                activePair.optimalLag > 0 ? 'leads' : 'lags'
              } by ${Math.abs(activePair.optimalLag)} tick(s))`
            : '(synchronous coupling)'}
        </div>
      )}
    </div>
  );
};
