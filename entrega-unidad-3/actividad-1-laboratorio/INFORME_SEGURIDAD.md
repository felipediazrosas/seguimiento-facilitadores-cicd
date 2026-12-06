# Informe de seguridad · Unidad 3 · Actividad 1

**Plataforma «Guía de estandarización y seguimiento de facilitadores»**
Estudiante: Luis Felipe Diaz Rosas · 6 de diciembre de 2026 · Repositorio: https://github.com/felipediazrosas/seguimiento-facilitadores-cicd

Cada cifra de este informe sale de una ejecución real; el archivo de respaldo se indica en cada sección (carpeta [EVIDENCIAS/reportes/](EVIDENCIAS/reportes/)).

## 1. Alcance y herramientas

| Capa | Herramienta | Dónde corre | ¿Bloquea? |
|---|---|---|---|
| Código propio (SAST, calidad) | **SonarQube** 26.10 Community | Jenkins, stage 3 | Sí: Quality Gate con `qualitygate.wait=true` |
| Dependencias (SCA) | **Snyk** Open Source 1.1308.4 | CI (job `snyk`) y Jenkins (stage 4) | Sí: HIGH/CRITICAL |
| Imagen de contenedor | **Snyk** Container | CI (job `snyk`) | Sí: HIGH/CRITICAL con actualización |
| Dependencias | npm audit | CI (job `security`) | Sí: nivel *high* |
| Secretos, CVE, IaC (Dockerfile, K8s) | Trivy 0.76.2 | CI (`security`, `docker`) y Jenkins (stage 7) | Sí: HIGH/CRITICAL corregibles; cualquier secreto |
| Dependencias desactualizadas | Dependabot | GitHub | No: abre PR (ejemplo: PR #3, ESLint 10.16.0) |
| Permisos en Kubernetes | Revisión con `kubectl auth can-i` | Manual, reproducible | — |
| Abuso en ejecución | Alerta de Grafana «Posible fuerza bruta» | Clúster | Avisa |

## 2. Resumen ejecutivo

| Fuente | Hallazgos | Estado |
|---|---|---|
| Trivy (IaC del laboratorio U3) | 5: 1 CRITICAL y 4 HIGH en RBAC | ✅ Corregidos (commit `cc3fbe9`) |
| npm audit | 2: 1 CRITICAL (`cross-spawn`) y 1 LOW (`minimatch`) | ✅ Corregidos (commit `bebc9a6`) |
| SonarQube (seguridad) | 3: 2× S2245 y 1× S5332 | ✅ Revisados: falsos positivos justificados |
| SonarQube (confiabilidad y mantenibilidad) | 12 + 1 | ⚠️ Recomendaciones (§6) |
| Trivy (imagen `bebc9a6e0752-b8`, Alpine 3.25) | 0 | ✅ |
| Snyk (dependencias e imagen) | — | ⏳ Integración lista; faltan la cuenta y el token del propietario (§4) |
| Revisión manual: SheetJS 0.18.5 incluida en `vendor/` | 2 CVE conocidas, que **ningún escáner detecta** | ⚠️ Riesgo abierto (§5) |

**Lectura:** al cierre no hay vulnerabilidades abiertas que los escáneres puedan detectar. Los dos riesgos reales que quedan son la librería SheetJS incluida en `vendor/` y la ausencia de un procedimiento de rotación de `DATA_KEY` (este último lo reveló el incidente de la Actividad 2). Ninguno de los dos lo encuentra una herramienta: se identificaron leyendo el código y operando el sistema.

## 3. SonarQube

**Fuente:** `reportes/06-sonarqube-resultados.txt` y capturas 17 y 18.

- **Quality Gate:** *Passed* en los 3 análisis, de las versiones `91f751b40bd8-b6`, `cc3fbe9df1a4-b7` y `bebc9a6e0752-b8`. La versión que registra SonarQube es la misma etiqueta de la imagen.
- **Medidas** (3 581 líneas de código):
  - Seguridad **A**: 0 vulnerabilidades abiertas después del triage.
  - Hotspots: 0.
  - Mantenibilidad **A**: 1 hallazgo.
  - Confiabilidad **C**: 11 bugs y 12 hallazgos.
  - Duplicación: 3,3 %.
  - Cobertura: 36,3 % en total (86 % en `server/`, que es lo que cubren las pruebas).

**Hallazgos de seguridad y su triage.** Se revisaron en el código antes de cerrarlos, y la justificación quedó como comentario en SonarQube:

| Regla | Ubicación | Veredicto | Razón |
|---|---|---|---|
| S2245 · PRNG inseguro | `server/server.js:73` | Falso positivo | `Math.random()` solo diferencia la marca de versión del caché (`/api/versions`). Las sesiones y los secretos usan `crypto.randomBytes` |
| S2245 · PRNG inseguro | `js/store.js:36` | Falso positivo | Es el id de un documento, no un secreto: la autorización la aplica el servidor según el rol, no la imprevisibilidad del id |
| S5332 · protocolo `http` | `server/server.js:487` | Falso positivo | `'http://x'` es la base para que `new URL()` interprete `req.url`, no una conexión. El TLS termina en el Ingress o balanceador (`COOKIE_SECURE=1`) |

**Limitación del Quality Gate:** el gate por defecto («Sonar way») evalúa solo el **código nuevo**. Por eso pasó aunque la confiabilidad total es C. Para la aplicación existente se recomienda una condición sobre el código total (calificación de confiabilidad ≤ B), una vez corregidos los hallazgos de §6.

## 4. Snyk

**Implementación:**
- **CI, job `snyk`:**
  - `snyk test --dev` (dependencias) y `snyk container test` (imagen Alpine).
  - Gates HIGH/CRITICAL y SARIF en *Security → Code scanning*.
  - `snyk monitor` desde `main`, que registra un snapshot en el panel de snyk.io y avisa ante vulnerabilidades nuevas sin necesidad de un push.
- **Jenkins:** stage «Dependencias (Snyk)» con la credencial `snyk-token`.

**Estado:** el token de Snyk pertenece a la cuenta del propietario y no se puede crear ni simular. Mientras falte:
- el job del CI muestra la advertencia `SNYK_TOKEN no configurado; análisis Snyk omitido`;
- Jenkins registra `Credencial snyk-token vacía: análisis Snyk omitido` (`reportes/03`).

Ninguno de los dos informa un resultado que no existe.

**Qué se espera encontrar** (por análisis, no como resultado):
- **Dependencias:** las mismas que ve npm audit (hoy 0, después de la corrección de §5). Snyk agrega la ruta de la dependencia y la versión de corrección.
- **Imagen:** Trivy reporta 0 vulnerabilidades en Alpine 3.25; Snyk Container lo contrastará con su propia base de datos.
- **SheetJS seguirá sin aparecer**, porque Snyk tampoco analiza un archivo minificado sin manifiesto.

> Cuando el token esté configurado, los resultados reales quedarán en el artefacto `snyk-reportes` del CI, en *Code scanning* (categorías `snyk-dependencias` y `snyk-contenedor`) y en `snyk-dependencias.json` del build de Jenkins.

## 5. Vulnerabilidades identificadas y corregidas

### 5.1 RBAC de Kubernetes: 5 hallazgos de Trivy
Fuentes: `reportes/07-trivy-gate-rbac-ci.txt`, `reportes/10-rbac-matriz-permisos.txt` y capturas 22 y 23.

| ID | Severidad | Riesgo concreto | Corrección |
|---|---|---|---|
| KSV-0041 | CRITICAL | kube-state-metrics podía **listar los Secrets** de todo el clúster: comprometer ese pod expondría `DATA_KEY` | ClusterRole reducido a pods, nodes, namespaces, PVC, services, deployments y replicasets |
| KSV-0047 | HIGH | `nodes/proxy` da acceso a la API del kubelet (incluido `exec` en cualquier pod del nodo) | Prometheus lee cAdvisor directamente con `nodes/metrics` |
| KSV-0053 | HIGH | Jenkins con `pods/exec`: un Jenkinsfile malicioso podría leer `/data` o la memoria del proceso | Verificación por `services/proxy`, solo GET y solo el Service `plataforma-guia` |
| KSV-0056 ×2 | HIGH | Jenkins podía modificar Services y NetworkPolicies: un cambio en el repositorio podría exponer la aplicación | Separación de funciones: el administrador crea la infraestructura y Jenkins solo la lee. `kubectl apply` no envía cambios si el objeto no cambió |

Se verificó que el flujo de despliegue siguiera funcionando con los permisos reducidos: en los builds #7 y #8, el namespace, el Service, el PVC y la NetworkPolicy aparecen como `unchanged`.

### 5.2 Dependencias: `cross-spawn` CRITICAL
Fuente: `reportes/04` y `05`.

- **Avisos:** `cross-spawn` 7.0.6 tenía GHSA-ghv9-86vm-4v8m (inyección de comandos en Windows) y dos avisos HIGH. `minimatch` 11.0.9 tenía uno LOW.
- **Alcance:** las dos son dependencias transitivas de ESLint, solo de desarrollo. No llegan a la imagen, cuyo runtime no tiene dependencias, pero sí al equipo del desarrollador y al runner del CI.
- **Corrección:** `npm audit fix` dejó `cross-spawn` en 7.1.2 y `minimatch` en 11.0.10, sin cambios en `package.json`.

## 6. Recomendaciones de mejora (priorizadas)

| # | Prioridad | Recomendación | Motivo |
|---|---|---|---|
| 1 | Alta | Actualizar SheetJS 0.18.5 → 0.20.3 (`cdn.sheetjs.com`) y probar «Actualizar desde Excel» y «Llevar al Excel» | CVE-2023-30533 (*prototype pollution*) y CVE-2024-22363 (ReDoS) al leer un Excel manipulado. Ningún escáner la detecta porque está incluida como archivo minificado |
| 2 | Alta | Procedimiento de **rotación de `DATA_KEY`** (re-cifrar con doble clave) y un respaldo del Secret en un gestor de secretos | El incidente de la Actividad 2 mostró que rotarla sin re-cifrar deja la plataforma fuera de servicio |
| 3 | Alta | Configurar el token de Snyk y un canal real de notificación de Grafana | Sin ellos, el SCA continuo y las alertas existen, pero nadie las recibe fuera del panel |
| 4 | Media | Corregir los 10 hallazgos S9383 (promesas sin `catch`) del frontend | Un error de red puede dejar la interfaz en un estado inconsistente sin aviso al usuario |
| 5 | Media | Quality Gate con condición sobre el código total (confiabilidad ≤ B) y pruebas del frontend | La cobertura total (36 %) y la calificación C no bloquean hoy |
| 6 | Media | Verificar el certificado del kubelet (CA o `serverTLSBootstrap`) en lugar de `insecure_skip_verify` | Aceptado en el laboratorio, cuyo certificado es autofirmado; no debe pasar a producción |
| 7 | Media | Usar el gestor de secretos institucional (Vault o Key Vault con External Secrets) | Hoy los Secrets se crean a mano y su respaldo es local |
| 8 | Baja | SonarQube con PostgreSQL en vez de H2 embebido; Jenkins sin lectura anónima | Son configuraciones válidas solo para un laboratorio local |

## 7. Riesgos aceptados (laboratorio)

| Riesgo | Por qué se acepta | Mitigación |
|---|---|---|
| `insecure_skip_verify` hacia el kubelet | Certificado autofirmado de Docker Desktop | Solo en el job de cAdvisor; el token de Prometheus es de solo lectura |
| Jenkins con acceso al socket de Docker | Es el diseño del laboratorio local | Puertos publicados solo en `127.0.0.1`; agentes efímeros en producción |
| Lectura anónima en Jenkins | Permite mostrar las ejecuciones en el laboratorio | Solo en `127.0.0.1` |
| `/metrics` sin autenticación | Solo se puede alcanzar dentro del clúster (Service ClusterIP) y no contiene datos personales | Pruebas que garantizan rutas plantilla, sin IDs ni usuarios |
