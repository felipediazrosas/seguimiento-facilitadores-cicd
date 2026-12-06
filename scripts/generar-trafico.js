#!/usr/bin/env node
/* =============================================================================
   Generador de tráfico para demostrar el monitoreo (Unidad 3).
   Simula el uso de la plataforma: un coordinador inicia sesión y consulta los
   datos, se sirven archivos estáticos y ocurren algunos errores esperables
   (rutas inexistentes, sesiones vencidas). Con --fuerza-bruta agrega intentos
   de inicio de sesión fallidos para probar la alerta de seguridad.

   Uso (con la plataforma expuesta, por ejemplo por kubectl port-forward):
     BASE_URL=http://localhost:8090 ADMIN_USER=... ADMIN_PASS=... \
       node scripts/generar-trafico.js --minutos 15 [--rps 4] [--fuerza-bruta]
   Las credenciales se leen del entorno; nunca se escriben en el repositorio.
   Sin dependencias (Node.js 22+).
   ============================================================================= */
'use strict';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};
const BASE = process.env.BASE_URL || 'http://localhost:8090';
const USER = process.env.ADMIN_USER;
const PASS = process.env.ADMIN_PASS;
const MINUTES = Number(arg('minutos', 10));
const RPS = Number(arg('rps', 4));
const BRUTE = arg('fuerza-bruta', false) === true;
if (!USER || !PASS) {
  console.error('Defina ADMIN_USER y ADMIN_PASS en el entorno.');
  process.exit(1);
}

const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'guia' };
let cookie = '';
const stats = {};
const count = k => (stats[k] = (stats[k] || 0) + 1);

async function req(method, path, body, extra = {}) {
  try {
    const r = await fetch(BASE + path, {
      method,
      headers: { ...H, ...(cookie ? { Cookie: cookie } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    await r.arrayBuffer();
    count(r.status);
    return r;
  } catch {
    count('error_red');
    return null;
  }
}

async function login() {
  const r = await req('POST', '/api/login', { usuario: USER, clave: PASS });
  if (r && r.status === 200) cookie = (r.headers.get('set-cookie') || '').split(';')[0];
}

// Mezcla de operaciones con su peso relativo (uso típico de la coordinación)
const OPS = [
  [30, () => req('GET', '/api/versions')],
  [15, () => req('GET', '/api/excel')],
  [10, () => req('GET', '/api/nov')],
  [10, () => req('GET', '/api/asig')],
  [8, () => req('GET', '/api/seg')],
  [6, () => req('GET', '/api/me')],
  [8, () => req('GET', '/')],
  [5, () => req('GET', '/js/app.js')],
  [3, () => req('GET', '/css/styles.css')],
  [2, () => req('GET', '/api/nov/no-existe-' + Math.floor(Math.random() * 1e6))], // 404
  [2, () => req('GET', '/pagina-inexistente.html')], // 404 estático
  [1, () => req('GET', '/api/me', undefined, { Cookie: 'sid=vencida' })] // 401
];
const TOTAL = OPS.reduce((a, [w]) => a + w, 0);
const pick = () => {
  let n = Math.random() * TOTAL;
  for (const [w, f] of OPS) if ((n -= w) < 0) return f;
  return OPS[0][1];
};

async function main() {
  await login();
  if (!cookie) {
    console.error('No se pudo iniciar sesión: revise BASE_URL y las credenciales.');
    process.exit(1);
  }
  const end = Date.now() + MINUTES * 60e3;
  console.log(`Tráfico hacia ${BASE} durante ${MINUTES} min a ~${RPS} pet/s${BRUTE ? ' + fuerza bruta' : ''}`);
  let tick = 0;
  while (Date.now() < end) {
    const jobs = [];
    for (let i = 0; i < RPS; i++) jobs.push(pick()());
    // Intentos fallidos con usuarios inexistentes (no bloquean la cuenta real)
    if (BRUTE) for (let i = 0; i < 2; i++) jobs.push(req('POST', '/api/login', { usuario: 'atacante' + (tick % 50), clave: 'x' + Math.random() }));
    await Promise.all(jobs);
    if (++tick % 60 === 0) {
      await login(); // renueva la sesión de vez en cuando
      console.log(new Date().toISOString(), JSON.stringify(stats));
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  console.log('Fin.', JSON.stringify(stats));
}
main();
