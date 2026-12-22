export type HeatmapPalette = 'ocean' | 'diverging' | 'emerald';

export interface CorrelationPanelOptions {
  colorPalette: HeatmapPalette;
  maxLag: number;
  showCellValues: boolean;
  creditText: string;
}
