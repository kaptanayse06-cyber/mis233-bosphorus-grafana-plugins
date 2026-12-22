import { DataFrame, FieldType } from '@grafana/data';

export interface ExtractedSeries {
  timestamps: number[];
  channels: Array<{ name: string; values: number[] }>;
  groundTruthAnomalies: number[] | null;
}

export interface ESNRunConfig {
  reservoirSize: number;
  forgettingFactor: number;
  forecastHorizon: number;
  anomalyThreshold: number;
  leakRate?: number;
  spectralRadius?: number;
}

export interface ForecastPoint {
  stepAhead: number;
  timestamp: number;
  predicted: number;
  upper: number;
  lower: number;
}

export interface AnomalyEvent {
  index: number;
  timestamp: number;
  actual: number;
  predicted: number;
  zScore: number;
}

export interface ESNAnalysisResult {
  oneStepPredictions: number[];
  ewmaBaseline: number[];
  residuals: number[];
  baselineResiduals: number[];
  upperBand: number[];
  lowerBand: number[];
  anomalies: AnomalyEvent[];
  futureForecast: ForecastPoint[];
  esnRmse: number;
  baselineRmse: number;
  rmseGainPct: number;
  esnF1: number | null;
  baselineF1: number | null;
  computeTimeMs: number;
  insightSummary: string;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function estimateSpectralRadius(W: number[][], iterations = 18): number {
  const n = W.length;
  let v: number[] = Array.from({ length: n }, (_, i) => (i % 2 === 0 ? 1 : -0.5));
  let norm = 1;

  for (let it = 0; it < iterations; it++) {
    const next = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      const row = W[i];
      for (let j = 0; j < n; j++) {
        sum += row[j] * v[j];
      }
      next[i] = sum;
    }
    norm = Math.sqrt(next.reduce((acc, val) => acc + val * val, 0)) || 1e-8;
    v = next.map((val) => val / norm);
  }
  return norm;
}

function computeF1(predictedFlags: boolean[], truthFlags: number[]): number {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (let i = 0; i < predictedFlags.length; i++) {
    const p = predictedFlags[i];
    const g = truthFlags[i] > 0.5;
    if (p && g) tp++;
    else if (p && !g) fp++;
    else if (!p && g) fn++;
  }
  if (tp === 0 && fp === 0 && fn === 0) {
    return 1;
  }
  const denom = 2 * tp + fp + fn;
  return denom === 0 ? 0 : (2 * tp) / denom;
}

export function extractSeriesFromFrames(frames: DataFrame[]): ExtractedSeries {
  if (!frames || frames.length === 0) {
    return { timestamps: [], channels: [], groundTruthAnomalies: null };
  }

  const primary = frames[0];
  const length = primary.length;
  if (length === 0) {
    return { timestamps: [], channels: [], groundTruthAnomalies: null };
  }

  const timeField = primary.fields.find((f) => f.type === FieldType.time);
  const timestamps: number[] = [];
  for (let i = 0; i < length; i++) {
    const rawT = timeField ? Number(timeField.values[i]) : Date.now() - (length - 1 - i) * 1000;
    timestamps.push(Number.isFinite(rawT) ? rawT : Date.now());
  }

  const channels: Array<{ name: string; values: number[] }> = [];
  let groundTruthAnomalies: number[] | null = null;

  for (const frame of frames) {
    if (frame.length !== length) {
      continue;
    }
    for (const field of frame.fields) {
      if (field.type !== FieldType.number) {
        continue;
      }
      const label = field.config?.displayNameFromDS || field.config?.displayName || field.name;
      const vals: number[] = [];
      for (let i = 0; i < length; i++) {
        const v = Number(field.values[i]);
        vals.push(Number.isFinite(v) ? v : 0);
      }

      if (/anomaly\s*flag/i.test(label) || /^anomaly$/i.test(field.name)) {
        groundTruthAnomalies = vals;
      } else {
        channels.push({ name: label, values: vals });
      }
    }
  }

  return { timestamps, channels, groundTruthAnomalies };
}

/**
 * Client-Side Online Echo State Network trained tick-by-tick via Recursive Least Squares (ESN-RLS).
 * Learns nonlinear temporal + multivariate dynamics directly in browser TypeScript (<1 ms per update).
 */
export function runOnlineESNForecaster(
  timestamps: number[],
  channels: Array<{ name: string; values: number[] }>,
  targetChannelIndex: number,
  groundTruthAnomalies: number[] | null,
  config: ESNRunConfig
): ESNAnalysisResult {
  const startClock = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const T = timestamps.length;
  if (T < 4 || channels.length === 0) {
    return {
      oneStepPredictions: [],
      ewmaBaseline: [],
      residuals: [],
      baselineResiduals: [],
      upperBand: [],
      lowerBand: [],
      anomalies: [],
      futureForecast: [],
      esnRmse: 0,
      baselineRmse: 0,
      rmseGainPct: 0,
      esnF1: null,
      baselineF1: null,
      computeTimeMs: 0,
      insightSummary: 'Waiting for sufficient time-series samples (need >= 4 points).',
    };
  }

  const safeTargetIdx = Math.min(Math.max(0, targetChannelIndex), channels.length - 1);
  const targetSeries = channels[safeTargetIdx].values;
  const targetName = channels[safeTargetIdx].name;

  // Use target channel first, plus up to 3 auxiliary multivariate channels as reservoir inputs
  const orderedChannels = [
    channels[safeTargetIdx],
    ...channels.filter((_, idx) => idx !== safeTargetIdx).slice(0, 3),
  ];
  const inputDim = orderedChannels.length;

  // Standardize each channel using sample statistics for numerical stability across arbitrary scales
  const stats = orderedChannels.map((ch) => {
    const mean = ch.values.reduce((a, b) => a + b, 0) / T;
    const variance = ch.values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / T;
    const std = Math.max(1e-5, Math.sqrt(variance));
    return { mean, std };
  });

  const targetMean = stats[0].mean;
  const targetStd = stats[0].std;

  const normInputs: number[][] = Array.from({ length: T }, (_, t) =>
    orderedChannels.map((ch, d) => (ch.values[t] - stats[d].mean) / stats[d].std)
  );

  const Nr = Math.max(8, Math.min(40, Math.round(config.reservoirSize || 20)));
  const lambda = Math.max(0.94, Math.min(0.999, config.forgettingFactor || 0.985));
  const horizon = Math.max(2, Math.min(24, Math.round(config.forecastHorizon || 8)));
  const threshold = Math.max(1.5, Math.min(4.0, config.anomalyThreshold || 2.35));
  const leakRate = config.leakRate ?? 0.68;
  const desiredRho = config.spectralRadius ?? 0.82;

  const rng = mulberry32(2332026);

  // Input weight matrix Win (Nr x (1 + inputDim))
  const Win: number[][] = Array.from({ length: Nr }, () =>
    Array.from({ length: 1 + inputDim }, () => (rng() * 2 - 1) * 0.55)
  );

  // Sparse recurrent reservoir matrix Wres (Nr x Nr) scaled to desired spectral radius < 1
  const rawWres: number[][] = Array.from({ length: Nr }, () =>
    Array.from({ length: Nr }, () => (rng() < 0.32 ? rng() * 2 - 1 : 0))
  );
  const currentRho = estimateSpectralRadius(rawWres);
  const scale = currentRho > 1e-6 ? desiredRho / currentRho : 1;
  const Wres = rawWres.map((row) => row.map((v) => v * scale));

  // Augmented readout dimension: [1, u_t (inputDim), x_t (Nr)]
  const readoutDim = 1 + inputDim + Nr;
  const w = new Array<number>(readoutDim).fill(0);
  // Initialize direct autoregressive skip weight to 0.75 for smooth cold start
  w[1] = 0.75;

  const ridgeInit = 0.85;
  const P: number[][] = Array.from({ length: readoutDim }, (_, i) =>
    Array.from({ length: readoutDim }, (__, j) => (i === j ? 1 / ridgeInit : 0))
  );

  let state = new Array<number>(Nr).fill(0);

  const stepReservoir = (prevState: number[], uVec: number[]): number[] => {
    const nextState = new Array<number>(Nr);
    for (let i = 0; i < Nr; i++) {
      let pre = Win[i][0]; // bias
      for (let d = 0; d < inputDim; d++) {
        pre += Win[i][d + 1] * uVec[d];
      }
      const wRow = Wres[i];
      for (let j = 0; j < Nr; j++) {
        pre += wRow[j] * prevState[j];
      }
      nextState[i] = (1 - leakRate) * prevState[i] + leakRate * Math.tanh(pre);
    }
    return nextState;
  };

  const makeFeatureVec = (uVec: number[], resState: number[]): number[] => [1, ...uVec, ...resState];

  const dot = (a: number[], b: number[]): number => {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  };

  const oneStepPredictions = new Array<number>(T).fill(targetSeries[0]);
  const ewmaBaseline = new Array<number>(T).fill(targetSeries[0]);
  const residuals = new Array<number>(T).fill(0);
  const baselineResiduals = new Array<number>(T).fill(0);
  const upperBand = new Array<number>(T).fill(targetSeries[0]);
  const lowerBand = new Array<number>(T).fill(targetSeries[0]);

  const esnAnomalyFlags = new Array<boolean>(T).fill(false);
  const baselineAnomalyFlags = new Array<boolean>(T).fill(false);
  const anomalies: AnomalyEvent[] = [];

  const warmup = Math.min(8, Math.max(3, Math.floor(T * 0.14)));
  let runningErrVar = 0.18; // in normalized units
  let baselineEwmaNorm = normInputs[0][0];
  let baselineErrVar = 0.25;

  // Prime t = 0 reservoir state
  state = stepReservoir(state, normInputs[0]);
  let prevZ = makeFeatureVec(normInputs[0], state);

  let esnSqErrSum = 0;
  let baseSqErrSum = 0;
  let evalCount = 0;

  for (let t = 1; t < T; t++) {
    const actualNorm = normInputs[t][0];

    // 1. Prior one-step prediction before seeing y_t
    const predNormRaw = dot(w, prevZ);
    const predNorm = Math.max(-5.5, Math.min(5.5, predNormRaw));
    const errNorm = actualNorm - predNorm;

    const predDenorm = predNorm * targetStd + targetMean;
    const baseDenorm = baselineEwmaNorm * targetStd + targetMean;

    oneStepPredictions[t] = Number(predDenorm.toFixed(4));
    ewmaBaseline[t] = Number(baseDenorm.toFixed(4));
    residuals[t] = Number((targetSeries[t] - predDenorm).toFixed(4));
    baselineResiduals[t] = Number((targetSeries[t] - baseDenorm).toFixed(4));

    const errStdNorm = Math.sqrt(Math.max(0.015, runningErrVar));
    const bandHalfWidth = threshold * errStdNorm * targetStd;
    upperBand[t] = Number((predDenorm + bandHalfWidth).toFixed(4));
    lowerBand[t] = Number((predDenorm - bandHalfWidth).toFixed(4));

    const zScore = Math.abs(errNorm) / errStdNorm;
    const baseErrNorm = actualNorm - baselineEwmaNorm;
    const baseZ = Math.abs(baseErrNorm) / Math.sqrt(Math.max(0.02, baselineErrVar));

    if (t >= warmup) {
      esnSqErrSum += residuals[t] * residuals[t];
      baseSqErrSum += baselineResiduals[t] * baselineResiduals[t];
      evalCount++;

      if (zScore > threshold) {
        esnAnomalyFlags[t] = true;
        anomalies.push({
          index: t,
          timestamp: timestamps[t],
          actual: targetSeries[t],
          predicted: oneStepPredictions[t],
          zScore: Number(zScore.toFixed(2)),
        });
      }
      if (baseZ > threshold) {
        baselineAnomalyFlags[t] = true;
      }
    }

    // Robust innovation variance update (clip extreme outliers so a spike does not mask subsequent spikes)
    const clippedErr = Math.min(Math.abs(errNorm), 2.2 * errStdNorm);
    runningErrVar = 0.88 * runningErrVar + 0.12 * (clippedErr * clippedErr);

    const clippedBaseErr = Math.min(Math.abs(baseErrNorm), 2.2 * Math.sqrt(baselineErrVar));
    baselineErrVar = 0.88 * baselineErrVar + 0.12 * (clippedBaseErr * clippedBaseErr);
    baselineEwmaNorm = 0.34 * actualNorm + 0.66 * baselineEwmaNorm;

    // 2. Online Recursive Least Squares (RLS) readout weight update
    // Down-weight gigantic anomalous spikes slightly during RLS update to preserve normal regime memory
    const rlsTarget = zScore > threshold * 1.35 ? predNorm + Math.sign(errNorm) * threshold * errStdNorm : actualNorm;
    const rlsErr = rlsTarget - predNorm;

    const Pz = new Array<number>(readoutDim).fill(0);
    for (let i = 0; i < readoutDim; i++) {
      let s = 0;
      const pRow = P[i];
      for (let j = 0; j < readoutDim; j++) {
        s += pRow[j] * prevZ[j];
      }
      Pz[i] = s;
    }

    const denom = lambda + dot(prevZ, Pz);
    const gain = Pz.map((v) => v / denom);

    for (let i = 0; i < readoutDim; i++) {
      w[i] += gain[i] * rlsErr;
    }

    const invLambda = 1 / lambda;
    for (let i = 0; i < readoutDim; i++) {
      const gi = gain[i];
      const pRow = P[i];
      for (let j = 0; j < readoutDim; j++) {
        pRow[j] = (pRow[j] - gi * Pz[j]) * invLambda;
      }
    }

    // 3. Advance reservoir state with observed input u_t
    state = stepReservoir(state, normInputs[t]);
    prevZ = makeFeatureVec(normInputs[t], state);
  }

  // Fill index 0 bands cleanly
  upperBand[0] = upperBand[1] ?? targetSeries[0];
  lowerBand[0] = lowerBand[1] ?? targetSeries[0];

  // Multi-step horizon rollout (t + 1 ... t + horizon)
  const avgStepMs =
    T > 1 ? Math.max(250, Math.round((timestamps[T - 1] - timestamps[0]) / (T - 1))) : 1000;
  const futureForecast: ForecastPoint[] = [];
  let rollState = [...state];
  let rollZ = [...prevZ];
  const lastCovariates = normInputs[T - 1].slice(1);
  const finalErrStd = Math.sqrt(Math.max(0.015, runningErrVar)) * targetStd;

  for (let h = 1; h <= horizon; h++) {
    const nextNorm = Math.max(-4.5, Math.min(4.5, dot(w, rollZ)));
    const nextVal = nextNorm * targetStd + targetMean;
    const uncertainty = threshold * finalErrStd * Math.sqrt(1 + 0.22 * (h - 1));

    futureForecast.push({
      stepAhead: h,
      timestamp: timestamps[T - 1] + h * avgStepMs,
      predicted: Number(nextVal.toFixed(4)),
      upper: Number((nextVal + uncertainty).toFixed(4)),
      lower: Number((nextVal - uncertainty).toFixed(4)),
    });

    // Decay auxiliary covariates gently toward mean (0 in standardized coordinates) during multi-step rollout
    const decayedCovs = lastCovariates.map((c) => c * Math.pow(0.9, h));
    const nextInput = [nextNorm, ...decayedCovs];
    rollState = stepReservoir(rollState, nextInput);
    rollZ = makeFeatureVec(nextInput, rollState);
  }

  const esnRmse = evalCount > 0 ? Math.sqrt(esnSqErrSum / evalCount) : 0;
  const baselineRmse = evalCount > 0 ? Math.sqrt(baseSqErrSum / evalCount) : 0;
  const rmseGainPct =
    baselineRmse > 1e-6 ? ((baselineRmse - esnRmse) / baselineRmse) * 100 : 0;

  let esnF1: number | null = null;
  let baselineF1: number | null = null;
  if (groundTruthAnomalies && groundTruthAnomalies.length === T) {
    const truthSlice = groundTruthAnomalies.slice(warmup);
    const hasAnyPositive = truthSlice.some((g) => g > 0.5);
    if (hasAnyPositive) {
      esnF1 = Number(computeF1(esnAnomalyFlags.slice(warmup), truthSlice).toFixed(3));
      baselineF1 = Number(computeF1(baselineAnomalyFlags.slice(warmup), truthSlice).toFixed(3));
    }
  }

  const endClock = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const computeTimeMs = Number(Math.max(0.05, endClock - startClock).toFixed(2));

  const lastActual = targetSeries[T - 1];
  const horizonEnd = futureForecast[futureForecast.length - 1]?.predicted ?? lastActual;
  const deltaPct =
    Math.abs(lastActual) > 1e-5 ? (((horizonEnd - lastActual) / Math.abs(lastActual)) * 100).toFixed(1) : '0.0';
  const direction = Number(deltaPct) > 1.5 ? 'upward' : Number(deltaPct) < -1.5 ? 'downward' : 'stable';
  const gainText =
    rmseGainPct >= 0
      ? `${rmseGainPct.toFixed(1)}% lower RMSE than EWMA baseline`
      : `tracking within ${Math.abs(rmseGainPct).toFixed(1)}% of EWMA baseline`;

  const insightSummary = `ESN-RLS (${Nr} reservoir neurons, λ=${lambda}) forecasts a ${direction} ${targetName} trajectory (${Number(deltaPct) >= 0 ? '+' : ''}${deltaPct}% over +${horizon} steps), achieving ${gainText} with ${anomalies.length} residual anomaly event(s) detected in ${computeTimeMs} ms.`;

  return {
    oneStepPredictions,
    ewmaBaseline,
    residuals,
    baselineResiduals,
    upperBand,
    lowerBand,
    anomalies,
    futureForecast,
    esnRmse: Number(esnRmse.toFixed(4)),
    baselineRmse: Number(baselineRmse.toFixed(4)),
    rmseGainPct: Number(rmseGainPct.toFixed(1)),
    esnF1,
    baselineF1,
    computeTimeMs,
    insightSummary,
  };
}
