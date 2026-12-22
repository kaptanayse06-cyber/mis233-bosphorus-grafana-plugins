'use strict';

/**
 * Bosphorus & Marmara Live Telemetry Server (WebSocket + REST JSON + REST CSV)
 * Developed by Ayşenaz Kaptan, Fall 2026 — Boğaziçi University MIS 233
 *
 * Zero external dependencies: uses built-in node:http and node:crypto (RFC 6455 WebSocket).
 */

const http = require('node:http');
const crypto = require('node:crypto');
const { URL } = require('node:url');

const PORT = Number(process.env.PORT || 4000);
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const STATIONS = {
  'Kandilli-Seismic': { currentBias: 2.3, tempBias: 16.4, vesselBias: 42, seismicScale: 1.25 },
  'Bebek-Current': { currentBias: 3.35, tempBias: 15.8, vesselBias: 50, seismicScale: 0.9 },
  'Kadikoy-WaterQuality': { currentBias: 1.85, tempBias: 17.3, vesselBias: 58, seismicScale: 0.85 },
  'Sarayburnu-Traffic': { currentBias: 2.75, tempBias: 16.7, vesselBias: 72, seismicScale: 1.0 },
};

let globalScenario = 'normal';
const startedAt = Date.now();

function deterministicNoise(step, channel) {
  const x = Math.sin(step * 12.9898 + channel * 78.233) * 43758.5453;
  return (x - Math.floor(x)) - 0.5;
}

function generateSample(stationName, timestampMs, stepIndex, scenarioOverride) {
  const stationKey = STATIONS[stationName] ? stationName : 'Kandilli-Seismic';
  const cfg = STATIONS[stationKey];
  const scenario = scenarioOverride || globalScenario;

  const n1 = deterministicNoise(stepIndex, 1) * 0.14;
  const n2 = deterministicNoise(stepIndex, 2) * 2.2;
  const n3 = deterministicNoise(stepIndex, 3) * 0.18;
  const n4 = deterministicNoise(stepIndex, 4) * 0.045;
  const n5 = deterministicNoise(stepIndex, 5) * 0.08;

  // Periodic natural micro-event every 38 ticks so online anomaly F1 evaluation always has ground-truth events
  const periodicPulse = stepIndex % 38 === 0 || stepIndex % 38 === 1;

  let currentSpeed =
    cfg.currentBias +
    0.68 * Math.sin(stepIndex / 7.5) +
    0.24 * Math.cos(stepIndex / 3.4) +
    n1;

  let vesselDensity =
    cfg.vesselBias +
    15 * Math.sin(stepIndex / 11.0 + 0.5) +
    5.5 * Math.cos(stepIndex / 4.8) +
    n2;

  // Lagged nonlinear coupling from previous steps
  const prevCurrent =
    cfg.currentBias + 0.68 * Math.sin((stepIndex - 1) / 7.5) + 0.24 * Math.cos((stepIndex - 1) / 3.4);
  const prevVessel =
    cfg.vesselBias + 15 * Math.sin((stepIndex - 2) / 11.0 + 0.5);

  let turbidity =
    2.6 +
    0.88 * prevCurrent +
    0.048 * prevVessel +
    0.22 * Math.sin(stepIndex / 5.5) +
    0.12 * Math.tanh((prevCurrent - 2.2) * 1.5) +
    n3;

  let seismicVelocity =
    (0.38 + 0.13 * Math.sin(stepIndex / 4.6) + 0.07 * Math.cos(stepIndex / 2.1) + n4) *
    cfg.seismicScale;

  let waterTemp =
    cfg.tempBias -
    0.34 * (currentSpeed - cfg.currentBias) +
    0.38 * Math.cos(stepIndex / 14.0) +
    n5;

  let anomaly = 0;

  if (periodicPulse) {
    seismicVelocity += 1.65 * cfg.seismicScale;
    turbidity += 2.1;
    anomaly = 1;
  }

  if (scenario === 'seismic_swarm') {
    const burst = 1.9 + 1.1 * Math.abs(Math.sin(stepIndex * 0.9));
    seismicVelocity += burst;
    turbidity += 1.4;
    anomaly = 1;
  } else if (scenario === 'wake_surge') {
    vesselDensity += 34;
    currentSpeed += 1.35;
    turbidity += 3.2;
    anomaly = 1;
  } else if (scenario === 'thermocline_drift') {
    const driftOffset = 2.4 + 0.5 * Math.sin(stepIndex / 6);
    waterTemp += driftOffset;
    currentSpeed -= 0.75;
    if (stepIndex % 5 === 0) {
      anomaly = 1;
    }
  }

  return {
    timestamp: timestampMs,
    station: stationKey,
    current_speed_kn: Number(Math.max(0.1, currentSpeed).toFixed(3)),
    seismic_velocity_mms: Number(Math.max(0.02, seismicVelocity).toFixed(3)),
    water_temp_c: Number(waterTemp.toFixed(3)),
    turbidity_ntu: Number(Math.max(0.3, turbidity).toFixed(3)),
    vessel_density: Number(Math.max(1, vesselDensity).toFixed(2)),
    anomaly,
    scenario,
  };
}

function generateSeries({ station = 'Kandilli-Seismic', points = 80, intervalMs = 1000, toMs = Date.now(), scenario }) {
  const safePoints = Math.min(400, Math.max(5, Number(points) || 80));
  const safeInterval = Math.min(60000, Math.max(200, Number(intervalMs) || 1000));
  const anchorTo = Number(toMs) || Date.now();
  const records = [];

  for (let i = safePoints - 1; i >= 0; i--) {
    const ts = anchorTo - i * safeInterval;
    const stepIndex = Math.floor(ts / safeInterval);
    records.push(generateSample(station, ts, stepIndex, scenario));
  }
  return records;
}

function toCsv(records) {
  const header = 'timestamp,station,current_speed_kn,seismic_velocity_mms,water_temp_c,turbidity_ntu,vessel_density,anomaly,scenario';
  const rows = records.map((r) =>
    [
      r.timestamp,
      r.station,
      r.current_speed_kn,
      r.seismic_velocity_mms,
      r.water_temp_c,
      r.turbidity_ntu,
      r.vessel_density,
      r.anomaly,
      r.scenario,
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

function encodeWsTextFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function decodeWsClientFrame(buffer) {
  if (buffer.length < 2) {
    return null;
  }
  const opcode = buffer[0] & 0x0f;
  if (opcode === 0x08) {
    return { opcode, text: '' };
  }
  const masked = (buffer[1] & 0x80) !== 0;
  let len = buffer[1] & 0x7f;
  let offset = 2;
  if (len === 126) {
    if (buffer.length < 4) return null;
    len = buffer.readUInt16BE(2);
    offset = 4;
  } else if (len === 127) {
    if (buffer.length < 10) return null;
    len = Number(buffer.readBigUInt64BE(2));
    offset = 10;
  }
  const maskLen = masked ? 4 : 0;
  if (buffer.length < offset + maskLen + len) {
    return null;
  }
  const payload = Buffer.alloc(len);
  if (masked) {
    const mask = buffer.subarray(offset, offset + 4);
    const data = buffer.subarray(offset + 4, offset + 4 + len);
    for (let i = 0; i < len; i++) {
      payload[i] = data[i] ^ mask[i % 4];
    }
  } else {
    buffer.copy(payload, 0, offset, offset + len);
  }
  return { opcode, text: payload.toString('utf8') };
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function createTelemetryServer() {
  const activeSockets = new Set();

  const server = http.createServer((req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    if (pathname === '/api/health' || pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'Bosphorus Telemetry Server',
          author: 'Developed by Ayşenaz Kaptan, Fall 2026',
          stations: Object.keys(STATIONS),
          activeScenario: globalScenario,
          uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        })
      );
      return;
    }

    if (pathname === '/api/stations') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ stations: Object.keys(STATIONS) }));
      return;
    }

    if (pathname === '/api/scenario') {
      const requested = parsedUrl.searchParams.get('name');
      if (requested && ['normal', 'seismic_swarm', 'wake_surge', 'thermocline_drift'].includes(requested)) {
        globalScenario = requested;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ activeScenario: globalScenario }));
      return;
    }

    if (pathname === '/api/telemetry') {
      const station = parsedUrl.searchParams.get('station') || 'Kandilli-Seismic';
      const points = Number(parsedUrl.searchParams.get('points') || 80);
      const intervalMs = Number(parsedUrl.searchParams.get('intervalMs') || 1000);
      const toMs = Number(parsedUrl.searchParams.get('to') || Date.now());
      const scenario = parsedUrl.searchParams.get('scenario') || undefined;

      const records = generateSeries({ station, points, intervalMs, toMs, scenario });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          station: STATIONS[station] ? station : 'Kandilli-Seismic',
          scenario: scenario || globalScenario,
          count: records.length,
          records,
        })
      );
      return;
    }

    if (pathname === '/api/telemetry.csv') {
      const station = parsedUrl.searchParams.get('station') || 'Kandilli-Seismic';
      const points = Number(parsedUrl.searchParams.get('points') || 80);
      const intervalMs = Number(parsedUrl.searchParams.get('intervalMs') || 1000);
      const toMs = Number(parsedUrl.searchParams.get('to') || Date.now());
      const scenario = parsedUrl.searchParams.get('scenario') || undefined;

      const records = generateSeries({ station, points, intervalMs, toMs, scenario });
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8' });
      res.end(toCsv(records));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Endpoint not found: ${pathname}` }));
  });

  server.on('upgrade', (req, socket) => {
    const parsedUrl = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    if (parsedUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }

    const acceptKey = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${acceptKey}`,
        '\r\n',
      ].join('\r\n')
    );

    let station = parsedUrl.searchParams.get('station') || 'Kandilli-Seismic';
    const intervalMs = Math.min(5000, Math.max(250, Number(parsedUrl.searchParams.get('intervalMs') || 1000)));
    const historyPoints = Math.min(200, Math.max(20, Number(parsedUrl.searchParams.get('points') || 60)));
    let clientScenario = parsedUrl.searchParams.get('scenario') || '';

    activeSockets.add(socket);

    const safeSend = (obj) => {
      if (!socket.destroyed && socket.writable) {
        socket.write(encodeWsTextFrame(JSON.stringify(obj)));
      }
    };

    // Send initial backfill window immediately so Grafana renders a full chart right away
    const initialHistory = generateSeries({
      station,
      points: historyPoints,
      intervalMs,
      toMs: Date.now(),
      scenario: clientScenario || undefined,
    });
    safeSend({ type: 'history', station, records: initialHistory });

    const timer = setInterval(() => {
      const now = Date.now();
      const stepIndex = Math.floor(now / intervalMs);
      const record = generateSample(station, now, stepIndex, clientScenario || undefined);
      safeSend({ type: 'tick', station, record });
    }, intervalMs);

    socket.on('data', (chunk) => {
      const frame = decodeWsClientFrame(chunk);
      if (!frame) return;
      if (frame.opcode === 0x08) {
        clearInterval(timer);
        activeSockets.delete(socket);
        socket.end();
        return;
      }
      if (frame.opcode === 0x09) {
        // Respond to ping with pong
        const pong = Buffer.from([0x8a, 0x00]);
        if (!socket.destroyed) socket.write(pong);
        return;
      }
      if (frame.opcode === 0x01 && frame.text) {
        try {
          const msg = JSON.parse(frame.text);
          if (msg.type === 'set_scenario' && typeof msg.scenario === 'string') {
            clientScenario = msg.scenario === 'global' ? '' : msg.scenario;
          }
          if (msg.type === 'set_station' && STATIONS[msg.station]) {
            station = msg.station;
          }
        } catch {
          // Ignore malformed client messages
        }
      }
    });

    const cleanup = () => {
      clearInterval(timer);
      activeSockets.delete(socket);
    };

    socket.on('close', cleanup);
    socket.on('end', cleanup);
    socket.on('error', cleanup);
  });

  server.closeAllSockets = () => {
    for (const s of activeSockets) {
      s.destroy();
    }
    activeSockets.clear();
  };

  return server;
}

if (require.main === module) {
  const srv = createTelemetryServer();
  srv.listen(PORT, '0.0.0.0', () => {
    console.log(`[Bosphorus Telemetry Server] Listening on http://0.0.0.0:${PORT} and ws://0.0.0.0:${PORT}/ws`);
  });
}

module.exports = { createTelemetryServer, generateSample, generateSeries, toCsv };
