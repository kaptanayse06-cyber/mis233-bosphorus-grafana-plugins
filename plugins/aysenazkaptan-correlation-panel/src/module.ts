import { PanelPlugin } from '@grafana/data';
import { CorrelationPanel } from './components/CorrelationPanel';
import { CorrelationPanelOptions } from './types';

export const plugin = new PanelPlugin<CorrelationPanelOptions>(CorrelationPanel).setPanelOptions(
  (builder) => {
    return builder
      .addSelect({
        path: 'colorPalette',
        name: 'Heatmap Color Scale',
        defaultValue: 'ocean',
        settings: {
          options: [
            { value: 'ocean', label: 'Bosphorus Ocean (Cyan / Rose)' },
            { value: 'emerald', label: 'Emerald / Crimson' },
            { value: 'diverging', label: 'Indigo / Amber' },
          ],
        },
      })
      .addSliderInput({
        path: 'maxLag',
        name: 'Max Lead/Lag Window (Ticks)',
        description: 'Search window [-τ, +τ] for optimal lagged cross-correlation',
        defaultValue: 4,
        settings: {
          min: 0,
          max: 8,
          step: 1,
        },
      })
      .addBooleanSwitch({
        path: 'showCellValues',
        name: 'Display Numeric Correlation Values',
        defaultValue: true,
      })
      .addTextInput({
        path: 'creditText',
        name: 'Developer Credit Badge',
        defaultValue: 'Developed by Ayşenaz Kaptan, Fall 2026',
      });
  }
);
