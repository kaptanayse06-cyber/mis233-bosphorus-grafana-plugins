import { createDataFrame, DataFrame, FieldType } from '@grafana/data';
import {
  BosphorusQuery,
  DEFAULT_QUERY,
  MetricFilter,
  ScenarioId,
  SignalOperation,
  StationId,
  TelemetryRecord,
} from './types';

const NUMERIC_KEYS: Array<keyof Pick<
  TelemetryRecord,
  'current_speed_kn' | 'seismic_velocity_mms' | 'turbidity_ntu' | 'water_temp_c' | 'vessel_density'
>> = [
  'current_speed_kn',
  'seismic_velocity_mms',
  'turbidity_ntu',
  'water_temp_c',
  'vessel_density',
];

const FIELD_LABELS: Record<string, string> = {
  current_speed_kn: 'Current Speed (kn)',
  seismic_velocity_mms: 'Seismic Velocity (mm/s)',
  turbidity_ntu: 'Turbidity (NTU)',
  water_temp_c: 'Water Temp (°C)',
  vessel_density: 'Vessel Density',
  anomaly: 'Anomaly Flag',
};

const STATION_BIASES: Record<StationId, { current: number; temp: number; vessel: number; seismic: number }> = {
  'Kandilli-Seismic': { current: 2.3, temp: 16.4, vessel: 42, seismic: 1.25 },
  'Bebek-Current': { current: 3.35, temp: 15.8, vessel: 50, seismic: 0.9 },
  'Kadikoy-WaterQuality': { current: 1.85, temp: 17.3, vessel: 58, seismic: 0.85 },
  'Sarayburnu-Traffic': { current: 2.75, temp: 16.7, vessel: 72, seismic: 1.0 },
};

export function generateMockTelemetry(
  station: StationId = 'Kandilli-Seismic',
  points = 75,
  intervalMs = 1000,
  toMs = Date.now(),
  scenario: ScenarioId = 'normal'
): TelemetryRecord[] {
  const safePoints = Math.max(5, Math.min(300, points));
  const bias = STATION_BIASES[station] || STATION_BIASES['Kandilli-Seismic'];
  const records: TelemetryRecord[] = [];

  for (let i = safePoints - 1; i >= 0; i--) {
    const ts = toMs - i * intervalMs;
    const step = Math.floor(ts / Math.max(200, intervalMs));
    const pulse = step % 36 === 0;

    let current = bias.current + 0.65 * Math.sin(step / 7.5) + 0.22 * Math.cos(step / 3.4);
    let vessel = bias.vessel + 14 * Math.sin(step / 11 + 0.5);
    let turbidity = 2.6 + 0.85 * current + 0.045 * vessel + 0.2 * Math.sin(step / 5.5);
    let seismic = (0.38 + 0.12 * Math.sin(step / 4.6) + 0.06 * Math.cos(step / 2.1)) * bias.seismic;
    let temp = bias.temp - 0.32 * (current - bias.current) + 0.35 * Math.cos(step / 14);
    let anomaly = pulse ? 1 : 0;

    if (pulse) {
      seismic += 1.6 * bias.seismic;
      turbidity += 1.9;
    }
    if (scenario === 'seismic_swarm') {
      seismic += 2.2;
      anomaly = 1;
    } else if (scenario === 'wake_surge') {
      vessel += 32;
      current += 1.25;
      turbidity += 2.8;
      anomaly = 1;
    } else if (scenario === 'thermocline_drift') {
      temp += 2.4;
      current -= 0.7;
    }

    records.push({
      timestamp: ts,
      station,
      current_speed_kn: Number(current.toFixed(3)),
      seismic_velocity_mms: Number(seismic.toFixed(3)),
      water_temp_c: Number(temp.toFixed(3)),
      turbidity_ntu: Number(turbidity.toFixed(3)),
      vessel_density: Number(vessel.toFixed(2)),
      anomaly,
      scenario,
    });
  }

  return records;
}

export function parseCsvTelemetry(csvText: string): TelemetryRecord[] {
  const lines = csvText
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return [];
  }

  const headers = lines[0].split(',').map((h) => h.trim());
  const idx = (name: string) => headers.indexOf(name);

  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.trim());
    return {
      timestamp: Number(cols[idx('timestamp')] || Date.now()),
      station: cols[idx('station')] || 'Kandilli-Seismic',
      current_speed_kn: Number(cols[idx('current_speed_kn')] || 0),
      seismic_velocity_mms: Number(cols[idx('seismic_velocity_mms')] || 0),
      water_temp_c: Number(cols[idx('water_temp_c')] || 0),
      turbidity_ntu: Number(cols[idx('turbidity_ntu')] || 0),
      vessel_density: Number(cols[idx('vessel_density')] || 0),
      anomaly: Number(cols[idx('anomaly')] || 0),
      scenario: cols[idx('scenario')] || 'normal',
    };
  });
}

export function applySignalOperation(
  records: TelemetryRecord[],
  operation: SignalOperation = 'raw'
): TelemetryRecord[] {
  if (records.length === 0 || operation === 'raw') {
    return records;
  }

  const cloned = records.map((r) => ({ ...r }));

  if (operation === 'moving_avg') {
    const windowSize = 5;
    for (const key of NUMERIC_KEYS) {
      for (let i = 0; i < records.length; i++) {
        const start = Math.max(0, i - windowSize + 1);
        let sum = 0;
        for (let j = start; j <= i; j++) {
          sum += records[j][key];
        }
        cloned[i][key] = Number((sum / (i - start + 1)).toFixed(4));
      }
    }
    return cloned;
  }

  if (operation === 'ewma') {
    const alpha = 0.32;
    for (const key of NUMERIC_KEYS) {
      let prev = records[0][key];
      cloned[0][key] = prev;
      for (let i = 1; i < records.length; i++) {
        prev = alpha * records[i][key] + (1 - alpha) * prev;
        cloned[i][key] = Number(prev.toFixed(4));
      }
    }
    return cloned;
  }

  if (operation === 'rate_of_change') {
    for (const key of NUMERIC_KEYS) {
      cloned[0][key] = 0;
      for (let i = 1; i < records.length; i++) {
        const dtSec = Math.max(0.1, (records[i].timestamp - records[i - 1].timestamp) / 1000);
        cloned[i][key] = Number(((records[i][key] - records[i - 1][key]) / dtSec).toFixed(4));
      }
    }
    return cloned;
  }

  if (operation === 'normalized') {
    for (const key of NUMERIC_KEYS) {
      const vals = records.map((r) => r[key]);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance = vals.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / vals.length;
      const std = Math.sqrt(variance) || 1;
      for (let i = 0; i < records.length; i++) {
        cloned[i][key] = Number(((records[i][key] - mean) / std).toFixed(4));
      }
    }
    return cloned;
  }

  return cloned;
}

export function recordsToDataFrame(records: TelemetryRecord[], rawQuery: BosphorusQuery): DataFrame {
  const query = { ...DEFAULT_QUERY, ...rawQuery };
  const transformed = applySignalOperation(records, query.operation || 'raw');
  const filter: MetricFilter = query.metricFilter || 'all';
  const activeKeys =
    filter === 'all' ? NUMERIC_KEYS : NUMERIC_KEYS.filter((k) => k === filter);

  if (query.format === 'table') {
    return createDataFrame({
      refId: query.refId,
      name: `${query.station} (${query.operation})`,
      meta: {
        preferredVisualisationType: 'table',
      },
      fields: [
        {
          name: 'Time',
          type: FieldType.time,
          values: transformed.map((r) => r.timestamp),
        },
        {
          name: 'Station',
          type: FieldType.string,
          values: transformed.map((r) => r.station),
        },
        ...activeKeys.map((key) => ({
          name: FIELD_LABELS[key] || key,
          type: FieldType.number,
          values: transformed.map((r) => r[key]),
        })),
        {
          name: 'Anomaly Flag',
          type: FieldType.number,
          values: transformed.map((r) => r.anomaly),
        },
        {
          name: 'Scenario',
          type: FieldType.string,
          values: transformed.map((r) => r.scenario),
        },
      ],
    });
  }

  return createDataFrame({
    refId: query.refId,
    name: `${query.station}`,
    meta: {
      preferredVisualisationType: 'graph',
    },
    fields: [
      {
        name: 'Time',
        type: FieldType.time,
        values: transformed.map((r) => r.timestamp),
      },
      ...activeKeys.map((key) => ({
        name: FIELD_LABELS[key] || key,
        type: FieldType.number,
        config: {
          displayNameFromDS: `${FIELD_LABELS[key] || key}`,
        },
        values: transformed.map((r) => r[key]),
      })),
      {
        name: 'Anomaly Flag',
        type: FieldType.number,
        config: {
          displayNameFromDS: 'Anomaly Flag',
        },
        values: transformed.map((r) => r.anomaly),
      },
    ],
  });
}
