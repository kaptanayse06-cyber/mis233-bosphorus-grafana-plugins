export type AccentTheme = 'cyan' | 'emerald' | 'amber' | 'rose';
export type PanelViewMode = 'forecast' | 'decomposition' | 'residuals';

export interface AIPanelOptions {
  accentTheme: AccentTheme;
  viewMode: PanelViewMode;
  forecastHorizon: number;
  reservoirSize: number;
  forgettingFactor: number;
  anomalyThreshold: number;
  showConfidenceBand: boolean;
  creditText: string;
}
