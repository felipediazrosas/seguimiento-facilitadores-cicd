/* ============================================================
   Pruebas del endpoint /metrics (Unidad 3 · monitoreo con Prometheus)
   Cada archivo de prueba corre en su propio proceso: aquí el servidor se
   carga con METRICS=1. En server.api.test.js se verifica que, sin la
   variable, /metrics no existe (comportamiento original).
   ============================================================ */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createMetrics, BUCKETS } = require('../server/metrics.js');

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'guia-metrics-'));
process.env.DATA_DIR = DATA_DIR;
process.env.DATA_KEY = 'clave-de-cifrado-solo-para-pruebas';
process.env.ADMIN_USER = 'coord.metricas';
process.env.ADMIN_PASS = 'clave-prueba-metricas-01';
process.env.METRICS = '1';
process.env.APP_VERSION = 'prueba-1';

const { server, bootstrap } = require('../server/server.js');
let base;

before(async () => {
  bootstrap();
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});

const scrape = async () => {
  const r = await fetch(base + '/metrics');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/plain; version=0\.0\.4/);
  return r.text();
};
const sample = (text, name, lbl) => {
  const line = text.split('\n').find(l => l.startsWith(name + lbl + ' '));
  return line === undefined ? undefined : Number(line.split(' ').pop());
};

describe('Endpoint /metrics (METRICS=1)', () => {
  test('expone build_info con la versión y las métricas del proceso', async () => {
    const t = await scrape();
    assert.equal(sample(t, 'plataforma_build_info', '{version="prueba-1"}'), 1);
    assert.ok(sample(t, 'process_resident_memory_bytes', '') > 0);
    assert.ok(sample(t, 'process_cpu_seconds_total', '') > 0);
    assert.equal(sample(t, 'plataforma_datos_cifrados', ''), 1);
  });

  test('cuenta peticiones por ruta PLANTILLA y estado (sin IDs ni usuarios en las etiquetas)', async () => {
    await fetch(base + '/api/health');
    await fetch(base + '/api/health');
    await fetch(base + '/api/nov/abc123'); // sin sesión → 401
    await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'guia' },
      body: JSON.stringify({ usuario: 'nadie.existe', clave: 'incorrecta-123' })
    });
    await fetch(base + '/no-existe.html');
    const t = await scrape();
    assert.equal(sample(t, 'plataforma_http_requests_total', '{method="GET",route="/api/health",status="200"}'), 2);
    assert.equal(sample(t, 'plataforma_http_requests_total', '{method="GET",route="/api/nov/:id",status="401"}'), 1);
    assert.equal(sample(t, 'plataforma_http_requests_total', '{method="POST",route="/api/login",status="401"}'), 1);
    assert.equal(sample(t, 'plataforma_http_requests_total', '{method="GET",route="static",status="404"}'), 1);
    assert.ok(!t.includes('abc123'), 'el ID del documento no debe aparecer');
    assert.ok(!t.includes('nadie.existe'), 'el usuario no debe aparecer');
  });

  test('el histograma de duración es acumulativo y coherente con _count', async () => {
    const t = await scrape();
    const route = '/api/health';
    const counts = BUCKETS.map(b =>
      sample(t, 'plataforma_http_request_duration_seconds_bucket', `{route="${route}",le="${b}"}`)
    );
    const inf = sample(t, 'plataforma_http_request_duration_seconds_bucket', `{route="${route}",le="+Inf"}`);
    const count = sample(t, 'plataforma_http_request_duration_seconds_count', `{route="${route}"}`);
    for (let i = 1; i < counts.length; i++) assert.ok(counts[i] >= counts[i - 1]);
    assert.equal(inf, count);
    assert.ok(count >= 2);
  });

  test('cuenta las sesiones activas después de un login válido', async () => {
    const r = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'guia' },
      body: JSON.stringify({ usuario: 'coord.metricas', clave: 'clave-prueba-metricas-01' })
    });
    assert.equal(r.status, 200);
    assert.ok(sample(await scrape(), 'plataforma_sesiones_activas', '') >= 1);
  });

  test('las rutas desconocidas de la API se agrupan (cardinalidad acotada)', async () => {
    await fetch(base + '/api/inventada-1');
    await fetch(base + '/api/inventada-2/x');
    const t = await scrape();
    assert.ok(!t.includes('inventada'));
    assert.ok(sample(t, 'plataforma_http_requests_total', '{method="GET",route="/api/otra",status="401"}') >= 2);
  });
});

describe('createMetrics (unidad)', () => {
  test('escapa comillas, barras y saltos de línea en las etiquetas', () => {
    const m = createMetrics({ routeOf: () => 'x', info: { version: 'a"b\\c\nd' } });
    assert.match(m.render(), /plataforma_build_info\{version="a\\"b\\\\c\\nd"\} 1/);
  });

  test('normaliza métodos HTTP desconocidos a OTHER', () => {
    const m = createMetrics({ routeOf: () => 'r' });
    const listeners = {};
    const res = { statusCode: 200, once: (ev, fn) => (listeners[ev] = fn) };
    m.observe({ method: 'PROPFIND' }, res, '/x');
    listeners.finish();
    assert.match(m.render(), /plataforma_http_requests_total\{method="OTHER",route="r",status="200"\} 1/);
  });
});
