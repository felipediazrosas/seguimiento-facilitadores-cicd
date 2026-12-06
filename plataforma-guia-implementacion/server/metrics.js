/* ============================================================
   metrics.js — Métricas Prometheus SIN dependencias (Unidad 3 · monitoreo)
   ------------------------------------------------------------
   Implementa el formato de exposición de texto de Prometheus (0.0.4) con:
     · Método RED por ruta plantilla (baja cardinalidad):
         plataforma_http_requests_total{method,route,status}
         plataforma_http_request_duration_seconds{route} (histograma)
     · Métricas del proceso Node.js (CPU, memoria, heap, inicio).
     · Medidores de negocio que entrega el servidor (sesiones activas, cifrado).
   No cambia la lógica de negocio: el servidor solo llama observe() al
   recibir cada petición y render() cuando se consulta /metrics.
   Las etiquetas nunca contienen datos personales (ni usuarios, ni IDs, ni IP).
   ============================================================ */
'use strict';

const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const CONTENT_TYPE = 'text/plain; version=0.0.4; charset=utf-8';

const esc = v => String(v).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
const labels = o =>
  '{' +
  Object.entries(o)
    .map(([k, v]) => `${k}="${esc(v)}"`)
    .join(',') +
  '}';

/**
 * @param {object} opts
 * @param {(pathname: string) => string} opts.routeOf  ruta plantilla (p. ej. /api/nov/:id)
 * @param {() => Record<string, {help: string, value: number}>} [opts.gauges]  medidores de la app
 * @param {Record<string, string>} [opts.info]  etiquetas de plataforma_build_info
 */
function createMetrics({ routeOf, gauges = () => ({}), info = {} }) {
  const requests = new Map(); // "method|route|status" -> contador
  const durations = new Map(); // route -> { counts[], sum, count }
  const startSeconds = Math.round(Date.now() / 1000 - process.uptime());

  function observe(req, res, pathname) {
    const t0 = process.hrtime.bigint();
    const method = METHODS.has(req.method) ? req.method : 'OTHER';
    const route = routeOf(pathname);
    res.once('finish', () => {
      const secs = Number(process.hrtime.bigint() - t0) / 1e9;
      const key = `${method}|${route}|${res.statusCode}`;
      requests.set(key, (requests.get(key) || 0) + 1);
      let h = durations.get(route);
      if (!h) durations.set(route, (h = { counts: BUCKETS.map(() => 0), sum: 0, count: 0 }));
      BUCKETS.forEach((b, i) => {
        if (secs <= b) h.counts[i]++;
      });
      h.sum += secs;
      h.count++;
    });
  }

  function render() {
    const out = [];
    const metric = (name, type, help, samples) => {
      out.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`);
      for (const [lbl, v] of samples) out.push(`${name}${lbl} ${v}`);
    };

    metric('plataforma_build_info', 'gauge', 'Versión de la plataforma en ejecución (valor fijo 1).', [
      [labels(info), 1]
    ]);
    metric(
      'plataforma_http_requests_total',
      'counter',
      'Peticiones HTTP atendidas por método, ruta plantilla y código de estado.',
      [...requests].map(([k, v]) => {
        const [method, route, status] = k.split('|');
        return [labels({ method, route, status }), v];
      })
    );
    const hist = [];
    for (const [route, h] of durations) {
      BUCKETS.forEach((b, i) => hist.push([labels({ route, le: b }), h.counts[i]]));
      hist.push([labels({ route, le: '+Inf' }), h.count]);
    }
    out.push(
      '# HELP plataforma_http_request_duration_seconds Duración de las peticiones HTTP por ruta plantilla.',
      '# TYPE plataforma_http_request_duration_seconds histogram'
    );
    for (const [lbl, v] of hist) out.push(`plataforma_http_request_duration_seconds_bucket${lbl} ${v}`);
    for (const [route, h] of durations) {
      out.push(`plataforma_http_request_duration_seconds_sum${labels({ route })} ${h.sum}`);
      out.push(`plataforma_http_request_duration_seconds_count${labels({ route })} ${h.count}`);
    }

    for (const [name, g] of Object.entries(gauges())) metric(name, 'gauge', g.help, [['', g.value]]);

    const cpu = process.cpuUsage(),
      mem = process.memoryUsage();
    metric('process_cpu_seconds_total', 'counter', 'Tiempo de CPU del proceso (usuario + sistema) en segundos.', [
      ['', (cpu.user + cpu.system) / 1e6]
    ]);
    metric('process_resident_memory_bytes', 'gauge', 'Memoria residente del proceso en bytes.', [['', mem.rss]]);
    metric('nodejs_heap_size_used_bytes', 'gauge', 'Heap de V8 en uso, en bytes.', [['', mem.heapUsed]]);
    metric('nodejs_heap_size_total_bytes', 'gauge', 'Heap de V8 reservado, en bytes.', [['', mem.heapTotal]]);
    metric('process_start_time_seconds', 'gauge', 'Inicio del proceso (segundos desde la época Unix).', [
      ['', startSeconds]
    ]);
    return out.join('\n') + '\n';
  }

  return { observe, render, contentType: CONTENT_TYPE };
}

module.exports = { createMetrics, BUCKETS };
