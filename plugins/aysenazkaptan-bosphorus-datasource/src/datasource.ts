import {
  DataFrame,
  DataQueryRequest,
  DataQueryResponse,
  DataSourceApi,
  DataSourceInstanceSettings,
  LoadingState,
  TestDataSourceResponse,
} from '@grafana/data';
import { combineLatest, from, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  BosphorusDataSourceOptions,
  BosphorusQuery,
  DEFAULT_QUERY,
  TelemetryRecord,
} from './types';
import {
  generateMockTelemetry,
  parseCsvTelemetry,
  recordsToDataFrame,
} from './transforms';

export class BosphorusDataSource extends DataSourceApi<BosphorusQuery, BosphorusDataSourceOptions> {
  apiUrl: string;
  wsUrl: string;

  constructor(instanceSettings: DataSourceInstanceSettings<BosphorusDataSourceOptions>) {
    super(instanceSettings);
    this.apiUrl = (instanceSettings.jsonData?.apiUrl || 'http://localhost:4000').replace(/\/+$/, '');
    this.wsUrl = (instanceSettings.jsonData?.wsUrl || 'ws://localhost:4000/ws').replace(/\/+$/, '');
  }

  query(options: DataQueryRequest<BosphorusQuery>): Observable<DataQueryResponse> {
    const activeTargets = options.targets.filter((t) => !t.hide);
    if (activeTargets.length === 0) {
      return from(Promise.resolve({ data: [], state: LoadingState.Done }));
    }

    const toMs = options.range?.to?.valueOf?.() || Date.now();

    const targetStreams: Array<Observable<{ frame?: DataFrame; streaming: boolean; error?: string }>> =
      activeTargets.map((rawTarget) => {
        const target: BosphorusQuery = { ...DEFAULT_QUERY, ...rawTarget };
        if (target.sourceMode === 'websocket') {
          return this.createWebSocketStream(target);
        }
        return from(this.executeHttpOrMockQuery(target, toMs));
      });

    return combineLatest(targetStreams).pipe(
      map((results) => {
        const firstError = results.find((r) => r.error)?.error;
        const frames = results.map((r) => r.frame).filter((f): f is DataFrame => Boolean(f));
        const anyStreaming = results.some((r) => r.streaming);

        if (firstError) {
          return {
            data: frames,
            state: LoadingState.Error,
            error: { message: firstError },
          };
        }

        return {
          data: frames,
          state: anyStreaming ? LoadingState.Streaming : LoadingState.Done,
        };
      })
    );
  }

  private createWebSocketStream(
    target: BosphorusQuery
  ): Observable<{ frame?: DataFrame; streaming: boolean; error?: string }> {
    return new Observable((subscriber) => {
      const station = target.station || 'Kandilli-Seismic';
      const maxPoints = Math.max(15, Math.min(250, Number(target.points) || 75));
      const intervalMs = Math.max(250, Math.min(5000, Number(target.intervalMs) || 1000));
      const scenario = target.scenario || 'normal';

      const url = `${this.wsUrl}?station=${encodeURIComponent(station)}&points=${maxPoints}&intervalMs=${intervalMs}&scenario=${encodeURIComponent(scenario)}`;
      let buffer: TelemetryRecord[] = [];
      let ws: WebSocket | null = null;
      let opened = false;

      try {
        ws = new WebSocket(url);
      } catch (err) {
        subscriber.next({
          streaming: false,
          error: `WebSocket initialization error (${url}): ${err instanceof Error ? err.message : String(err)}`,
        });
        subscriber.complete();
        return;
      }

      ws.onopen = () => {
        opened = true;
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data));
          if (payload.type === 'history' && Array.isArray(payload.records)) {
            buffer = payload.records.slice(-maxPoints);
          } else if (payload.type === 'tick' && payload.record) {
            buffer = [...buffer, payload.record].slice(-maxPoints);
          }
          if (buffer.length > 0) {
            subscriber.next({
              frame: recordsToDataFrame(buffer, target),
              streaming: true,
            });
          }
        } catch (parseErr) {
          subscriber.next({
            streaming: false,
            error: `Malformed WebSocket payload: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`,
          });
        }
      };

      ws.onerror = () => {
        subscriber.next({
          streaming: false,
          error: `Unreachable WebSocket stream at ${this.wsUrl}. Ensure the Bosphorus Telemetry Server is running or switch Mode to Mock Local Dataset.`,
        });
      };

      ws.onclose = () => {
        if (!opened) {
          subscriber.next({
            streaming: false,
            error: `WebSocket connection closed before handshake (${this.wsUrl}).`,
          });
        }
      };

      return () => {
        if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
          ws.close();
        }
      };
    });
  }

  private async executeHttpOrMockQuery(
    target: BosphorusQuery,
    toMs: number
  ): Promise<{ frame?: DataFrame; streaming: boolean; error?: string }> {
    const station = target.station || 'Kandilli-Seismic';
    const points = Math.max(10, Math.min(300, Number(target.points) || 75));
    const intervalMs = Math.max(250, Math.min(10000, Number(target.intervalMs) || 1000));
    const scenario = target.scenario || 'normal';

    if (target.sourceMode === 'mock_local') {
      const records = generateMockTelemetry(station, points, intervalMs, toMs, scenario);
      return {
        frame: recordsToDataFrame(records, target),
        streaming: false,
      };
    }

    const endpoint =
      target.sourceMode === 'rest_csv'
        ? `${this.apiUrl}/api/telemetry.csv`
        : `${this.apiUrl}/api/telemetry`;
    const queryString = `station=${encodeURIComponent(station)}&points=${points}&intervalMs=${intervalMs}&to=${toMs}&scenario=${encodeURIComponent(scenario)}`;
    const fullUrl = `${endpoint}?${queryString}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

    try {
      const response = await fetch(fullUrl, { signal: controller.signal });
      clearTimeout(timeout);

      if (!response.ok) {
        return {
          streaming: false,
          error: `Telemetry API HTTP ${response.status} (${response.statusText}) from ${endpoint}`,
        };
      }

      let records: TelemetryRecord[] = [];
      if (target.sourceMode === 'rest_csv') {
        const csvText = await response.text();
        records = parseCsvTelemetry(csvText);
      } else {
        const body = await response.json();
        records = Array.isArray(body.records) ? body.records : [];
      }

      return {
        frame: recordsToDataFrame(records, target),
        streaming: false,
      };
    } catch (err) {
      clearTimeout(timeout);
      const reason = err instanceof Error ? err.message : String(err);
      return {
        streaming: false,
        error: `Unreachable Telemetry API (${this.apiUrl}): ${reason}. Check server connectivity or switch Source Mode to Mock Local Dataset.`,
      };
    }
  }

  async testDatasource(): Promise<TestDataSourceResponse> {
    const healthUrl = `${this.apiUrl}/api/health`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    try {
      const response = await fetch(healthUrl, { signal: controller.signal });
      clearTimeout(timeout);

      if (!response.ok) {
        return {
          status: 'error',
          message: `API responded with HTTP ${response.status} at ${healthUrl}`,
        };
      }

      const data = await response.json();
      const stationCount = Array.isArray(data.stations) ? data.stations.length : 0;
      return {
        status: 'success',
        message: `Connected to ${data.service || 'Bosphorus Telemetry Server'} (${stationCount} stations active). Developed by Ayşenaz Kaptan, Fall 2026.`,
      };
    } catch (err) {
      clearTimeout(timeout);
      return {
        status: 'error',
        message: `Unreachable API at ${healthUrl}: ${err instanceof Error ? err.message : 'Connection failed'}. Start the telemetry container or verify URL.`,
      };
    }
  }
}
