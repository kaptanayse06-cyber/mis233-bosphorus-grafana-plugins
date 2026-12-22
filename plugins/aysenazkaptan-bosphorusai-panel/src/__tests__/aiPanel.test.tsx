import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { createDataFrame, FieldType, LoadingState } from '@grafana/data';
import { runOnlineESNForecaster } from '../ai/esnRls';
import { BosphorusAIPanel } from '../components/BosphorusAIPanel';

describe('Bosphorus Online ESN-RLS Client-Side AI & Panel', () => {
  it('learns coupled oscillatory signals online and outperforms EWMA baseline RMSE', () => {
    const N = 90;
    const timestamps = Array.from({ length: N }, (_, i) => 1700000000000 + i * 1000);
    const driver = Array.from({ length: N }, (_, i) => 2.5 + 0.9 * Math.sin(i / 4.2));
    const response = Array.from(
      { length: N },
      (_, i) => 4.0 + 0.85 * (i > 0 ? driver[i - 1] : driver[0]) + 0.35 * Math.cos(i / 3.1)
    );

    const res = runOnlineESNForecaster(
      timestamps,
      [
        { name: 'Turbidity (NTU)', values: response },
        { name: 'Current Speed (kn)', values: driver },
      ],
      0,
      null,
      {
        reservoirSize: 22,
        forgettingFactor: 0.985,
        forecastHorizon: 6,
        anomalyThreshold: 2.4,
      }
    );

    expect(res.futureForecast).toHaveLength(6);
    expect(res.esnRmse).toBeLessThan(res.baselineRmse);
    expect(res.rmseGainPct).toBeGreaterThan(0);
  });

  it('detects injected anomaly spikes in client-side streaming series', () => {
    const N = 60;
    const timestamps = Array.from({ length: N }, (_, i) => 1700000000000 + i * 1000);
    const values = Array.from({ length: N }, (_, i) => 2.0 + 0.3 * Math.sin(i / 5));
    const truth = new Array<number>(N).fill(0);

    // Inject sharp anomaly spike at index 42
    values[42] += 3.8;
    truth[42] = 1;

    const res = runOnlineESNForecaster(
      timestamps,
      [{ name: 'Seismic Velocity (mm/s)', values }],
      0,
      truth,
      {
        reservoirSize: 18,
        forgettingFactor: 0.985,
        forecastHorizon: 5,
        anomalyThreshold: 2.2,
      }
    );

    expect(res.anomalies.some((a) => a.index === 42)).toBe(true);
    expect(res.esnF1).not.toBeNull();
  });

  it('renders panel UI with mandatory author name and supports interactive mode switching', () => {
    const frame = createDataFrame({
      fields: [
        { name: 'Time', type: FieldType.time, values: [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000] },
        { name: 'Current Speed (kn)', type: FieldType.number, values: [2.1, 2.3, 2.5, 2.4, 2.2, 3.9, 2.3, 2.4] },
        { name: 'Turbidity (NTU)', type: FieldType.number, values: [5.1, 5.2, 5.5, 5.6, 5.4, 7.2, 5.5, 5.4] },
      ],
    });

    render(
      <BosphorusAIPanel
        id={1}
        data={{ series: [frame], state: LoadingState.Done, timeRange: {} as any }}
        timeRange={{} as any}
        timeZone="browser"
        options={{
          accentTheme: 'cyan',
          viewMode: 'forecast',
          forecastHorizon: 6,
          reservoirSize: 16,
          forgettingFactor: 0.985,
          anomalyThreshold: 2.2,
          showConfidenceBand: true,
          creditText: 'Developed by Ayşenaz Kaptan, Fall 2026',
        }}
        onOptionsChange={jest.fn()}
        onChangeTimeRange={jest.fn()}
        replaceVariables={(s) => s}
        fieldConfig={{ defaults: {}, overrides: [] }}
        onFieldConfigChange={jest.fn()}
        width={760}
        height={380}
        transparent={false}
        title="Bosphorus AI"
        eventBus={{} as any}
        renderCounter={1}
      />
    );

    expect(screen.getByTestId('author-credit-badge')).toHaveTextContent(
      'Developed by Ayşenaz Kaptan, Fall 2026'
    );
    expect(screen.getByTestId('esn-forecast-svg')).toBeInTheDocument();

    // Switch mode interactively
    fireEvent.click(screen.getByRole('button', { name: /residuals/i }));
    expect(screen.getByText(/Client-Side AI Analysis:/i)).toBeInTheDocument();
  });
});
