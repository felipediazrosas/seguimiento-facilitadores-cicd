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
| Snyk Open Source (80 dependencias) | 3, todos en `uri-js@4.4.1` y sin corrección: 1 HIGH y 2 MEDIUM | ⚠️ HIGH aceptado con vencimiento (`.snyk`, hasta el 2027-01-06); los MEDIUM quedan abiertos, por debajo del umbral (§4) |
| Snyk Container (imagen Alpine 3.25) | 0 en 19 paquetes | ✅ |
| Revisión manual: SheetJS 0.18.5 incluida en `vendor/` | 2 CVE conocidas, que **ningún escáner detecta** | ⚠️ Riesgo abierto (§5) |

**Lectura:** al cierre no hay vulnerabilidades HIGH ni CRITICAL abiertas.

- **La única excepción es explícita:** `uri-js`, solo de desarrollo y sin corrección publicada, aceptada con justificación y fecha de vencimiento.
- **Snyk aportó un hallazgo que ninguna otra herramienta vio:** npm audit y Trivy no reportan `uri-js`. Es el argumento a favor de combinar fuentes de vulnerabilidades.
- **Los dos riesgos reales que quedan los descubrió la revisión humana, no una herramienta:**
  - la librería SheetJS incluida en `vendor/`, identificada leyendo el código;
  - la falta de un procedimiento de rotación de `DATA_KEY`, revelada al operar el sistema en el incidente de la Actividad 2.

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

Fuentes: `reportes/11` a `14` (logs de Jenkins y JSON de Snyk) y capturas 25 y 26.

**Implementación:**
- **CI, job `snyk`:**
  - `snyk test --dev` sobre las dependencias.
  - `snyk container test` sobre la imagen runtime, con `--exclude-app-vulns` porque el runtime no tiene dependencias de aplicación.
  - SARIF en *Security → Code scanning*.
  - Gates HIGH/CRITICAL (en la imagen, solo lo que tiene actualización).
  - `snyk monitor` desde `main`, que registra snapshots en snyk.io y envía avisos por correo cuando se publica una vulnerabilidad nueva, incluso sin que haya un push.
- **Jenkins:** stage «Dependencias (Snyk)» con la credencial `snyk-token`.

**Qué pasó al activarlo:** el mismo día en que se configuró el token, Snyk **bloqueó los dos pipelines**:
- CI: run 47698711065, en rojo en «Gate — Snyk dependencias».
- Jenkins: build #10, en rojo antes de construir la imagen.

| Hallazgo | Severidad | Paquete y ruta | ¿Tiene corrección? | Decisión |
|---|---|---|---|---|
| SNYK-JS-URIJS-19963963 · Infinite loop | HIGH | `uri-js@4.4.1` por `eslint@10.15.0 > ajv@6.15.0` | No: 4.4.1 es la última versión, y ESLint 10.16.0 sigue usando `ajv@6` | **Riesgo aceptado** en `plataforma-guia-implementacion/.snyk`, solo para ese ID, **vence el 2027-01-06** |
| SNYK-JS-URIJS-19963961 · Improper encoding | MEDIUM | Igual | No | Abierto; bajo el umbral del gate; visible en Code scanning |
| SNYK-JS-URIJS-20341609 · Uncaught exception | MEDIUM | Igual | No | Abierto; bajo el umbral del gate; visible en Code scanning |

**Por qué se aceptó el riesgo y no se apagó el gate:**
- `uri-js` solo lo usa ESLint para validar sus propios esquemas de configuración, que son archivos del repositorio y no entrada de usuarios.
- No llega a la imagen.
- Su peor efecto posible es un lint colgado en el CI, que el `timeout-minutes` del job corta.

Quitar `--dev` o subir el umbral habría ocultado cualquier vulnerabilidad futura en las herramientas de build. La excepción con vencimiento, en cambio, documenta la decisión y obliga a revisarla dentro de 30 días.

**Resultados después de la política** (CI run 47699053600 y main 47699426600 en verde; Jenkins build #11 en verde, disparado por el cambio en el repositorio):

| Análisis | Resultado |
|---|---|
| Snyk Open Source | 80 dependencias · **0 abiertas ≥ HIGH** · 1 ignorada (justificada) · 2 MEDIUM informativas |
| Snyk Container | `node:24-alpine` (Alpine 3.25) · 19 paquetes · **0 vulnerabilidades** |
| Snyk monitor | Snapshots de los proyectos `plataforma-guia-dependencias` y `plataforma-guia-contenedor` registrados en snyk.io desde `main` |

**Qué no ve Snyk:** como se anticipaba, SheetJS 0.18.5 no aparece, porque está incluida como archivo minificado y sin manifiesto (§6, recomendación 1).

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
| 3 | Alta | Configurar un canal real de notificación de Grafana | Sin él, las alertas solo se ven en el panel |
| 4 | Media | Revisar la excepción de `uri-js` antes del 2027-01-06: actualizar si ESLint migra a `ajv@8`, o renovarla con una nueva justificación | Evita que el riesgo aceptado se vuelva permanente sin decisión |
| 5 | Media | Corregir los 10 hallazgos S9383 (promesas sin `catch`) del frontend | Un error de red puede dejar la interfaz en un estado inconsistente sin aviso al usuario |
| 6 | Media | Quality Gate con condición sobre el código total (confiabilidad ≤ B) y pruebas del frontend | La cobertura total (36 %) y la calificación C no bloquean hoy |
| 7 | Media | Verificar el certificado del kubelet (CA o `serverTLSBootstrap`) en lugar de `insecure_skip_verify` | Aceptado en el laboratorio, cuyo certificado es autofirmado; no debe pasar a producción |
| 8 | Media | Usar el gestor de secretos institucional (Vault o Key Vault con External Secrets) | Hoy los Secrets se crean a mano y su respaldo es local |
| 9 | Baja | SonarQube con PostgreSQL en vez de H2 embebido; Jenkins sin lectura anónima | Son configuraciones válidas solo para un laboratorio local |

## 7. Riesgos aceptados (laboratorio)

| Riesgo | Por qué se acepta | Mitigación |
|---|---|---|
| `insecure_skip_verify` hacia el kubelet | Certificado autofirmado de Docker Desktop | Solo en el job de cAdvisor; el token de Prometheus es de solo lectura |
| Jenkins con acceso al socket de Docker | Es el diseño del laboratorio local | Puertos publicados solo en `127.0.0.1`; agentes efímeros en producción |
| Lectura anónima en Jenkins | Permite mostrar las ejecuciones en el laboratorio | Solo en `127.0.0.1` |
| `uri-js@4.4.1` HIGH (SNYK-JS-URIJS-19963963) | No existe corrección; solo está en las herramientas de desarrollo | Excepción limitada al ID y con vencimiento (2027-01-06); `snyk monitor` avisará si cambia |
| `/metrics` sin autenticación | Solo se puede alcanzar dentro del clúster (Service ClusterIP) y no contiene datos personales | Pruebas que garantizan rutas plantilla, sin IDs ni usuarios |
