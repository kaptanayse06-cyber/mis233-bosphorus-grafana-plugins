import { DataFrame, FieldType } from '@grafana/data';

export interface ChannelData {
  name: string;
  shortName: string;
  values: number[];
}

export interface PairCorrelation {
  rowIdx: number;
  colIdx: number;
  rZero: number;
  peakR: number;
  optimalLag: number;
}

export interface AttributionScore {
  name: string;
  shortName: string;
  zMagnitude: number;
  sharePct: number;
  latestValue: number;
}

export function extractNumericChannels(frames: DataFrame[]): ChannelData[] {
  const result: ChannelData[] = [];
  if (!frames || frames.length === 0) {
    return result;
  }
  const baseLen = frames[0].length;
  if (baseLen < 3) {
    return result;
  }

  for (const frame of frames) {
    if (frame.length !== baseLen) continue;
    for (const field of frame.fields) {
      if (field.type !== FieldType.number) continue;
      const fullName = field.config?.displayNameFromDS || field.config?.displayName || field.name;
      if (/anomaly\s*flag/i.test(fullName) || /^anomaly$/i.test(field.name)) {
        continue;
      }
      const values: number[] = [];
      for (let i = 0; i < baseLen; i++) {
        const v = Number(field.values[i]);
        values.push(Number.isFinite(v) ? v : 0);
      }
      const shortName = fullName.replace(/\s*\(.*?\)\s*/g, '').slice(0, 14);
      result.push({ name: fullName, shortName, values });
    }
  }
  return result.slice(0, 6);
}

export function pearsonAtLag(a: number[], b: number[], lag: number): number {
  const n = a.length;
  const xs: number[] = [];
  const ys: number[] = [];

  for (let t = 0; t < n; t++) {
    const tShifted = t + lag;
    if (tShifted >= 0 && tShifted < n) {
      xs.push(a[t]);
      ys.push(b[tShifted]);
    }
  }

  if (xs.length < 3) {
    return 0;
  }

  const meanX = xs.reduce((s, v) => s + v, 0) / xs.length;
  const meanY = ys.reduce((s, v) => s + v, 0) / ys.length;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const denom = Math.sqrt(denX * denY);
  if (denom < 1e-9) {
    return 0;
  }
  return Math.max(-1, Math.min(1, num / denom));
}

export function computeCorrelationMatrix(
  channels: ChannelData[],
  maxLag = 4
): PairCorrelation[][] {
  const k = channels.length;
  const safeLag = Math.max(0, Math.min(8, Math.round(maxLag)));
  const matrix: PairCorrelation[][] = [];

  for (let i = 0; i < k; i++) {
    const row: PairCorrelation[] = [];
    for (let j = 0; j < k; j++) {
      if (i === j) {
        row.push({ rowIdx: i, colIdx: j, rZero: 1, peakR: 1, optimalLag: 0 });
        continue;
      }
      const rZero = pearsonAtLag(channels[i].values, channels[j].values, 0);
      let peakR = rZero;
      let optimalLag = 0;

      for (let lag = -safeLag; lag <= safeLag; lag++) {
        if (lag === 0) continue;
        const r = pearsonAtLag(channels[i].values, channels[j].values, lag);
        if (Math.abs(r) > Math.abs(peakR)) {
          peakR = r;
          optimalLag = lag;
        }
      }

      row.push({
        rowIdx: i,
        colIdx: j,
        rZero: Number(rZero.toFixed(3)),
        peakR: Number(peakR.toFixed(3)),
        optimalLag,
      });
    }
    matrix.push(row);
  }

  return matrix;
}

export function computeSensorAttribution(channels: ChannelData[]): AttributionScore[] {
  if (channels.length === 0) {
    return [];
  }

  const rawScores = channels.map((ch) => {
    const n = ch.values.length;
    const mean = ch.values.reduce((a, b) => a + b, 0) / n;
    const variance = ch.values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / n;
    const std = Math.max(1e-5, Math.sqrt(variance));

    // Evaluate peak standardized excursion across the recent 6 ticks so active anomalies highlight clearly
    const tail = ch.values.slice(Math.max(0, n - 6));
    const maxRecentZ = Math.max(...tail.map((v) => Math.abs(v - mean) / std));
    return {
      name: ch.name,
      shortName: ch.shortName,
      zMagnitude: Number(maxRecentZ.toFixed(2)),
      latestValue: ch.values[n - 1],
    };
  });

  const totalZ = rawScores.reduce((s, r) => s + r.zMagnitude, 0) || 1;
  return rawScores
    .map((r) => ({
      ...r,
      sharePct: Number(((r.zMagnitude / totalZ) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.sharePct - a.sharePct);
}
