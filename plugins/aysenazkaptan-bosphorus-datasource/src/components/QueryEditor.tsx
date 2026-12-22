import React, { ChangeEvent } from 'react';
import { QueryEditorProps } from '@grafana/data';
import { BosphorusDataSource } from '../datasource';
import {
  BosphorusDataSourceOptions,
  BosphorusQuery,
  DEFAULT_QUERY,
  MetricFilter,
  OutputFormat,
  ScenarioId,
  SignalOperation,
  SourceMode,
  StationId,
} from '../types';

type Props = QueryEditorProps<BosphorusDataSource, BosphorusQuery, BosphorusDataSourceOptions>;

const fieldBoxStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  minWidth: 165,
};

const selectStyle: React.CSSProperties = {
  padding: '6px 8px',
  borderRadius: 4,
  border: '1px solid rgba(148,163,184,0.45)',
  background: 'rgba(15,23,42,0.55)',
  color: 'inherit',
  fontSize: 12,
};

export const QueryEditor: React.FC<Props> = ({ query, onChange, onRunQuery }) => {
  const q: BosphorusQuery = { ...DEFAULT_QUERY, ...query };

  const updateField = <K extends keyof BosphorusQuery>(key: K, value: BosphorusQuery[K]) => {
    onChange({ ...q, [key]: value });
    onRunQuery();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '6px 2px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '6px 10px',
          borderRadius: 5,
          background: 'rgba(14,165,233,0.12)',
          border: '1px solid rgba(56,189,248,0.28)',
          fontSize: 12,
        }}
      >
        <span>
          <strong>Bosphorus Query Builder</strong> — Developed by Ayşenaz Kaptan, Fall 2026
        </span>
        <span style={{ fontSize: 11, opacity: 0.8 }}>Mode: {q.sourceMode?.toUpperCase()}</span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div style={fieldBoxStyle}>
          <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="qe-station">
            Monitoring Station
          </label>
          <select
            id="qe-station"
            style={selectStyle}
            value={q.station}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => updateField('station', e.target.value as StationId)}
          >
            <option value="Kandilli-Seismic">Kandilli-Seismic (North)</option>
            <option value="Bebek-Current">Bebek-Current (Narrows)</option>
            <option value="Kadikoy-WaterQuality">Kadikoy-WaterQuality (South)</option>
            <option value="Sarayburnu-Traffic">Sarayburnu-Traffic (AIS)</option>
          </select>
        </div>

        <div style={fieldBoxStyle}>
          <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="qe-mode">
            Source Transport
          </label>
          <select
            id="qe-mode"
            style={selectStyle}
            value={q.sourceMode}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => updateField('sourceMode', e.target.value as SourceMode)}
          >
            <option value="websocket">Live WebSocket Stream</option>
            <option value="rest_json">REST API (JSON)</option>
            <option value="rest_csv">REST API (CSV Parser)</option>
            <option value="mock_local">Mock Local JSON/CSV</option>
          </select>
        </div>

        <div style={fieldBoxStyle}>
          <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="qe-format">
            Output Format
          </label>
          <select
            id="qe-format"
            style={selectStyle}
            value={q.format}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => updateField('format', e.target.value as OutputFormat)}
          >
            <option value="timeseries">Time-Series DataFrame</option>
            <option value="table">Table DataFrame</option>
          </select>
        </div>

        <div style={fieldBoxStyle}>
          <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="qe-operation">
            Datasource Operation
          </label>
          <select
            id="qe-operation"
            style={selectStyle}
            value={q.operation}
            onChange={(e: ChangeEvent<HTMLSelectElement>) =>
              updateField('operation', e.target.value as SignalOperation)
            }
          >
            <option value="raw">Raw Sensor Values</option>
            <option value="moving_avg">5-Point Moving Average</option>
            <option value="ewma">EWMA Smoothing (α=0.32)</option>
            <option value="rate_of_change">Rate of Change (dy/dt)</option>
            <option value="normalized">Z-Score Standardized</option>
          </select>
        </div>

        <div style={fieldBoxStyle}>
          <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="qe-metric">
            Channel Filter
          </label>
          <select
            id="qe-metric"
            style={selectStyle}
            value={q.metricFilter}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => updateField('metricFilter', e.target.value as MetricFilter)}
          >
            <option value="all">All Multivariate Channels</option>
            <option value="current_speed_kn">Current Speed (kn)</option>
            <option value="seismic_velocity_mms">Seismic Velocity (mm/s)</option>
            <option value="turbidity_ntu">Turbidity (NTU)</option>
            <option value="water_temp_c">Water Temp (°C)</option>
            <option value="vessel_density">Vessel Density</option>
          </select>
        </div>

        <div style={fieldBoxStyle}>
          <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="qe-scenario">
            Event / Anomaly Scenario
          </label>
          <select
            id="qe-scenario"
            style={selectStyle}
            value={q.scenario}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => updateField('scenario', e.target.value as ScenarioId)}
          >
            <option value="normal">Normal Strait Regime</option>
            <option value="seismic_swarm">Micro-Seismic Swarm</option>
            <option value="wake_surge">Tanker Wake Surge</option>
            <option value="thermocline_drift">Thermocline Drift</option>
          </select>
        </div>

        <div style={{ ...fieldBoxStyle, minWidth: 110 }}>
          <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="qe-points">
            Window Points
          </label>
          <input
            id="qe-points"
            type="number"
            min={15}
            max={250}
            style={selectStyle}
            value={q.points ?? 75}
            onChange={(e: ChangeEvent<HTMLInputElement>) => updateField('points', Number(e.target.value) || 75)}
          />
        </div>

        <div style={{ ...fieldBoxStyle, minWidth: 110 }}>
          <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="qe-interval">
            Tick Interval (ms)
          </label>
          <select
            id="qe-interval"
            style={selectStyle}
            value={q.intervalMs ?? 1000}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => updateField('intervalMs', Number(e.target.value))}
          >
            <option value={500}>500 ms (2 Hz)</option>
            <option value={1000}>1000 ms (1 Hz)</option>
            <option value={2000}>2000 ms (0.5 Hz)</option>
          </select>
        </div>
      </div>
    </div>
  );
};
