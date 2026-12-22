import React, { ChangeEvent } from 'react';
import { DataSourcePluginOptionsEditorProps } from '@grafana/data';
import { BosphorusDataSourceOptions } from '../types';

type Props = DataSourcePluginOptionsEditorProps<BosphorusDataSourceOptions>;

export const ConfigEditor: React.FC<Props> = ({ options, onOptionsChange }) => {
  const { jsonData } = options;

  const onApiUrlChange = (event: ChangeEvent<HTMLInputElement>) => {
    onOptionsChange({
      ...options,
      jsonData: {
        ...jsonData,
        apiUrl: event.target.value,
      },
    });
  };

  const onWsUrlChange = (event: ChangeEvent<HTMLInputElement>) => {
    onOptionsChange({
      ...options,
      jsonData: {
        ...jsonData,
        wsUrl: event.target.value,
      },
    });
  };

  return (
    <div style={{ maxWidth: 680, fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div
        style={{
          padding: '10px 14px',
          marginBottom: 16,
          borderRadius: 6,
          background: 'linear-gradient(90deg, rgba(14,165,233,0.16), rgba(34,211,238,0.06))',
          border: '1px solid rgba(56,189,248,0.35)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <strong style={{ fontSize: 13 }}>Bosphorus &amp; Marmara Telemetry Data Source</strong>
          <div style={{ fontSize: 12, opacity: 0.85 }}>
            Developed by Ayşenaz Kaptan, Fall 2026 • Boğaziçi University MIS 233
          </div>
        </div>
        <span
          style={{
            fontSize: 11,
            padding: '3px 8px',
            borderRadius: 12,
            background: 'rgba(56,189,248,0.2)',
            fontWeight: 600,
          }}
        >
          WS + REST + CSV
        </span>
      </div>

      <div style={{ marginBottom: 14 }}>
        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }} htmlFor="bosphorus-api-url">
          REST API Base URL
        </label>
        <input
          id="bosphorus-api-url"
          type="text"
          value={jsonData.apiUrl ?? 'http://localhost:4000'}
          onChange={onApiUrlChange}
          placeholder="http://localhost:4000"
          style={{
            width: '100%',
            padding: '7px 10px',
            borderRadius: 4,
            border: '1px solid rgba(148,163,184,0.4)',
            background: 'transparent',
            color: 'inherit',
          }}
        />
        <small style={{ fontSize: 11, opacity: 0.72 }}>
          Serves <code>/api/health</code>, <code>/api/telemetry</code> (JSON), and <code>/api/telemetry.csv</code> (CSV).
        </small>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }} htmlFor="bosphorus-ws-url">
          Live WebSocket Stream URL
        </label>
        <input
          id="bosphorus-ws-url"
          type="text"
          value={jsonData.wsUrl ?? 'ws://localhost:4000/ws'}
          onChange={onWsUrlChange}
          placeholder="ws://localhost:4000/ws"
          style={{
            width: '100%',
            padding: '7px 10px',
            borderRadius: 4,
            border: '1px solid rgba(148,163,184,0.4)',
            background: 'transparent',
            color: 'inherit',
          }}
        />
        <small style={{ fontSize: 11, opacity: 0.72 }}>
          Streams real-time Bosphorus station ticks via RxJS <code>Observable</code>. Tip: Test error handling by entering an unreachable port and clicking Save &amp; test.
        </small>
      </div>
    </div>
  );
};
