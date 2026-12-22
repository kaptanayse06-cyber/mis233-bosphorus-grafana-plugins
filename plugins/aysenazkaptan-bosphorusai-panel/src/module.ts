import { PanelPlugin } from '@grafana/data';
import { BosphorusAIPanel } from './components/BosphorusAIPanel';
import { AIPanelOptions } from './types';

export const plugin = new PanelPlugin<AIPanelOptions>(BosphorusAIPanel).setPanelOptions((builder) => {
  return builder
    .addSelect({
      path: 'accentTheme',
      name: 'Color Theme',
      description: 'Primary visualization accent palette',
      defaultValue: 'cyan',
      settings: {
        options: [
          { value: 'cyan', label: 'Bosphorus Cyan' },
          { value: 'emerald', label: 'Marmara Emerald' },
          { value: 'amber', label: 'Seismic Amber' },
          { value: 'rose', label: 'Alert Rose' },
        ],
      },
    })
    .addSelect({
      path: 'viewMode',
      name: 'Default View Mode',
      description: 'Choose Neural Forecast, Trend Decomposition, or Residual Error comparison',
      defaultValue: 'forecast',
      settings: {
        options: [
          { value: 'forecast', label: 'ESN-RLS Forecast + Confidence Band' },
          { value: 'decomposition', label: 'Trend & Residual Decomposition' },
          { value: 'residuals', label: 'ESN vs Baseline Residual Error' },
        ],
      },
    })
    .addSliderInput({
      path: 'forecastHorizon',
      name: 'AI Forecast Horizon (Steps)',
      description: 'Number of future steps rolled out by the client-side Echo State Network',
      defaultValue: 8,
      settings: {
        min: 3,
        max: 20,
        step: 1,
      },
    })
    .addSliderInput({
      path: 'reservoirSize',
      name: 'ESN Reservoir Neurons (Nr)',
      description: 'Size of the recurrent Echo State reservoir in browser JS',
      defaultValue: 20,
      settings: {
        min: 10,
        max: 36,
        step: 2,
      },
    })
    .addSliderInput({
      path: 'forgettingFactor',
      name: 'RLS Forgetting Factor (λ)',
      description: 'Online adaptation speed (lower adapts faster to concept drift)',
      defaultValue: 0.985,
      settings: {
        min: 0.95,
        max: 0.999,
        step: 0.005,
      },
    })
    .addSliderInput({
      path: 'anomalyThreshold',
      name: 'Anomaly Threshold (σ)',
      description: 'Z-score residual threshold for anomaly flagging and confidence ribbon',
      defaultValue: 2.35,
      settings: {
        min: 1.6,
        max: 3.5,
        step: 0.05,
      },
    })
    .addBooleanSwitch({
      path: 'showConfidenceBand',
      name: 'Show Prediction Confidence Band',
      defaultValue: true,
    })
    .addTextInput({
      path: 'creditText',
      name: 'Developer Credit Badge',
      description: 'Mandatory author credit displayed in the panel header',
      defaultValue: 'Developed by Ayşenaz Kaptan, Fall 2026',
    });
});
