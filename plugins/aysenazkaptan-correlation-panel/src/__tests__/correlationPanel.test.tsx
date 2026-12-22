import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { createDataFrame, FieldType, LoadingState } from '@grafana/data';
import { computeCorrelationMatrix, computeSensorAttribution } from '../analytics';
import { CorrelationPanel } from '../components/CorrelationPanel';

describe('Bosphorus Correlation & Attribution Additional Panel', () => {
  it('identifies lagged cross-correlation accurately between coupled channels', () => {
    const N = 40;
    const current = Array.from({ length: N }, (_, i) => Math.sin(i / 3));
    // Turbidity lags current by +2 ticks
    const turbidity = Array.from({ length: N }, (_, i) => (i >= 2 ? current[i - 2] : 0));

    const matrix = computeCorrelationMatrix(
      [
        { name: 'Current Speed', shortName: 'Current', values: current },
        { name: 'Turbidity', shortName: 'Turbidity', values: turbidity },
      ],
      4
    );

    expect(matrix[0][1].peakR).toBeGreaterThan(0.95);
    expect(matrix[0][1].optimalLag).toBe(2);

    const attr = computeSensorAttribution([
      { name: 'Current Speed', shortName: 'Current', values: current },
      { name: 'Turbidity', shortName: 'Turbidity', values: turbidity },
    ]);
    expect(attr).toHaveLength(2);
    expect(attr[0].sharePct + attr[1].sharePct).toBeCloseTo(100, 0);
  });

  it('renders mandatory author credit and supports cell click drill-down', () => {
    const frame = createDataFrame({
      fields: [
        { name: 'Time', type: FieldType.time, values: [1, 2, 3, 4, 5, 6, 7, 8] },
        { name: 'Current Speed (kn)', type: FieldType.number, values: [2.0, 2.4, 2.8, 2.5, 2.1, 2.3, 2.9, 3.1] },
        { name: 'Turbidity (NTU)', type: FieldType.number, values: [4.0, 4.5, 5.1, 4.8, 4.2, 4.4, 5.2, 5.6] },
        { name: 'Water Temp (°C)', type: FieldType.number, values: [17.0, 16.8, 16.5, 16.7, 17.1, 16.9, 16.4, 16.2] },
      ],
    });

    render(
      <CorrelationPanel
        id={2}
        data={{ series: [frame], state: LoadingState.Done, timeRange: {} as any }}
        timeRange={{} as any}
        timeZone="browser"
        options={{
          colorPalette: 'ocean',
          maxLag: 3,
          showCellValues: true,
          creditText: 'Developed by Ayşenaz Kaptan, Fall 2026',
        }}
        onOptionsChange={jest.fn()}
        onChangeTimeRange={jest.fn()}
        replaceVariables={(s) => s}
        fieldConfig={{ defaults: {}, overrides: [] }}
        onFieldConfigChange={jest.fn()}
        width={680}
        height={320}
        transparent={false}
        title="Bosphorus Correlation"
        eventBus={{} as any}
        renderCounter={1}
      />
    );

    expect(screen.getByTestId('correlation-author-badge')).toHaveTextContent(
      'Developed by Ayşenaz Kaptan, Fall 2026'
    );

    fireEvent.click(screen.getByTestId('corr-cell-0-2'));
    expect(screen.getByTestId('pair-drilldown-bar')).toHaveTextContent(/Current Speed ↔ Water Temp/i);
  });
});
