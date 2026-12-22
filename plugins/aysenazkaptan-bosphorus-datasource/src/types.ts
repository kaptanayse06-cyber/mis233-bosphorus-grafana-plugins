import { DataQuery, DataSourceJsonData } from '@grafana/data';

export type StationId =
  | 'Kandilli-Seismic'
  | 'Bebek-Current'
  | 'Kadikoy-WaterQuality'
  | 'Sarayburnu-Traffic';

export type SourceMode = 'websocket' | 'rest_json' | 'rest_csv' | 'mock_local';

export type OutputFormat = 'timeseries' | 'table';

export type SignalOperation =
  | 'raw'
  | 'moving_avg'
  | 'ewma'
  | 'rate_of_change'
  | 'normalized';

export type MetricFilter =
  | 'all'
  | 'current_speed_kn'
  | 'seismic_velocity_mms'
  | 'turbidity_ntu'
  | 'water_temp_c'
  | 'vessel_density';

export type ScenarioId =
  | 'normal'
  | 'seismic_swarm'
  | 'wake_surge'
  | 'thermocline_drift';

export interface BosphorusQuery extends DataQuery {
  station?: StationId;
  sourceMode?: SourceMode;
  format?: OutputFormat;
  operation?: SignalOperation;
  metricFilter?: MetricFilter;
  scenario?: ScenarioId;
  points?: number;
  intervalMs?: number;
}

export const DEFAULT_QUERY: Partial<BosphorusQuery> = {
  station: 'Kandilli-Seismic',
  sourceMode: 'websocket',
  format: 'timeseries',
  operation: 'raw',
  metricFilter: 'all',
  scenario: 'normal',
  points: 75,
  intervalMs: 1000,
};

export interface BosphorusDataSourceOptions extends DataSourceJsonData {
  apiUrl?: string;
  wsUrl?: string;
}

export interface TelemetryRecord {
  timestamp: number;
  station: string;
  current_speed_kn: number;
  seismic_velocity_mms: number;
  water_temp_c: number;
  turbidity_ntu: number;
  vessel_density: number;
  anomaly: number;
  scenario: string;
}
