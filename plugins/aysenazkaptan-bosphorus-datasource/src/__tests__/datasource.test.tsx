import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DataSourceInstanceSettings, FieldType, LoadingState } from '@grafana/data';
import { firstValueFrom } from 'rxjs';
import {
  applySignalOperation,
  generateMockTelemetry,
  parseCsvTelemetry,
  recordsToDataFrame,
} from '../transforms';
import { BosphorusDataSource } from '../datasource';
import { ConfigEditor } from '../components/ConfigEditor';
import { QueryEditor } from '../components/QueryEditor';
import { BosphorusDataSourceOptions } from '../types';

describe('Bosphorus Telemetry Data Source Plugin', () => {
  it('parses CSV telemetry payloads into typed records', () => {
    const csv = [
      'timestamp,station,current_speed_kn,seismic_velocity_mms,water_temp_c,turbidity_ntu,vessel_density,anomaly,scenario',
      '1700000000000,Bebek-Current,3.25,0.42,15.9,6.8,51.2,0,normal',
      '1700000001000,Bebek-Current,3.40,1.95,15.8,8.4,53.0,1,seismic_swarm',
    ].join('\n');

    const rows = parseCsvTelemetry(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].station).toBe('Bebek-Current');
    expect(rows[0].current_speed_kn).toBeCloseTo(3.25);
    expect(rows[1].anomaly).toBe(1);
  });

  it('converts telemetry records to both Time-Series and Table DataFrames', () => {
    const records = generateMockTelemetry('Kandilli-Seismic', 20, 1000, 1700000020000, 'normal');

    const tsFrame = recordsToDataFrame(records, {
      refId: 'A',
      format: 'timeseries',
      metricFilter: 'current_speed_kn',
    });
    expect(tsFrame.fields[0].type).toBe(FieldType.time);
    expect(tsFrame.fields).toHaveLength(3); // Time + Current Speed + Anomaly Flag

    const tableFrame = recordsToDataFrame(records, {
      refId: 'B',
      format: 'table',
      metricFilter: 'all',
    });
    const stationField = tableFrame.fields.find((f) => f.name === 'Station');
    expect(stationField?.type).toBe(FieldType.string);
    expect(tableFrame.length).toBe(20);
  });

  it('applies datasource operations (moving_avg, ewma, rate_of_change, normalized)', () => {
    const records = generateMockTelemetry('Sarayburnu-Traffic', 25, 1000, 1700000025000, 'wake_surge');
    const normalized = applySignalOperation(records, 'normalized');
    const mean =
      normalized.reduce((sum, r) => sum + r.current_speed_kn, 0) / normalized.length;
    expect(Math.abs(mean)).toBeLessThan(1e-2);

    const smoothed = applySignalOperation(records, 'ewma');
    expect(smoothed).toHaveLength(25);
  });

  it('handles unreachable REST API errors gracefully without crashing', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:9999'));

    const settings = {
      id: 1,
      uid: 'bosphorus-ds',
      type: 'aysenazkaptan-bosphorus-datasource',
      name: 'Bosphorus DS',
      jsonData: { apiUrl: 'http://localhost:9999', wsUrl: 'ws://localhost:9999/ws' },
    } as unknown as DataSourceInstanceSettings<BosphorusDataSourceOptions>;

    const ds = new BosphorusDataSource(settings);
    const health = await ds.testDatasource();
    expect(health.status).toBe('error');
    expect(health.message).toContain('Unreachable API');

    const response = await firstValueFrom(
      ds.query({
        targets: [{ refId: 'A', sourceMode: 'rest_json', station: 'Kandilli-Seismic' }],
      } as any)
    );
    expect(response.state).toBe(LoadingState.Error);
    expect(response.error?.message).toContain('Unreachable Telemetry API');

    global.fetch = originalFetch;
  });

  it('renders mandatory author attribution in ConfigEditor and QueryEditor', () => {
    render(
      <ConfigEditor
        options={{ jsonData: {} } as any}
        onOptionsChange={jest.fn()}
      />
    );
    expect(screen.getByText(/Developed by Ayşenaz Kaptan, Fall 2026/i)).toBeInTheDocument();

    render(
      <QueryEditor
        datasource={{} as any}
        query={{ refId: 'A' }}
        onChange={jest.fn()}
        onRunQuery={jest.fn()}
      />
    );
    expect(screen.getAllByText(/Developed by Ayşenaz Kaptan, Fall 2026/i).length).toBeGreaterThanOrEqual(2);
  });
});
