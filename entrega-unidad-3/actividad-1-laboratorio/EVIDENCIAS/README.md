# Evidencias · Unidad 3 · Actividad 1

Todas las evidencias provienen de ejecuciones reales del 6 de diciembre de 2026. Las capturas se tomaron con Chrome sin interfaz sobre los servicios en ejecución, y los reportes se exportaron por API o desde los logs. Ninguno contiene secretos: se verificó buscando en los archivos cada contraseña y token del laboratorio.

La numeración de las capturas empieza en 12 para no repetir los números 01–11 de la entrega de la U2 (`entrega-actividad-3/EVIDENCIAS/capturas/`).

## Capturas (`capturas/`)

| Archivo | Herramienta | Qué muestra |
|---|---|---|
| `12-grafana-dashboard-operacion.png` | Grafana | Dashboard completo (21 paneles) con tráfico real: disponibilidad, CPU y memoria contra el límite, RED, estado de pods y anotaciones de despliegue |
| `13-prometheus-targets.png` | Prometheus | Las 4 fuentes de métricas en estado UP (app, cAdvisor, kube-state-metrics y Prometheus) |
| `14-jenkins-stage-view-u3.png` | Jenkins | Stage View de los builds #6 (falla en el despliegue), #7 y #8 con los stages nuevos (SonarQube, Snyk, Kubernetes), más la tendencia de pruebas JUnit |
| `15-jenkins-build8-stages.png` | Jenkins | Build #8 **disparado por un cambio en el repositorio**: los 11 stages en verde, hasta «Desplegar (Kubernetes)» |
| `16-jenkins-build8-pruebas-junit.png` | Jenkins | 51 pruebas publicadas desde el reporte JUnit, sin fallos |
| `17-sonarqube-resumen.png` | SonarQube | Quality Gate *Passed* sobre la versión `bebc9a6e0752-b8`: seguridad A, confiabilidad C, cobertura 36,3 % |
| `18-sonarqube-hallazgos.png` | SonarQube | Los 15 hallazgos; los 3 de seguridad marcados como falso positivo, con su comentario |
| `19-grafana-alertas-fuerza-bruta-firing.png` | Grafana | Las 7 alertas provisionadas; «Posible fuerza bruta» en *Firing* durante la prueba controlada |
| `20-grafana-panel-logins-fallidos.png` | Grafana | Panel de inicios de sesión fallidos: sube a 80/min y cruza el umbral de 10 |
| `21-grafana-replicas-recreate-despliegues.png` | Grafana | Réplicas disponibles: caen a 0 en cada despliegue (estrategia `Recreate`), alineadas con las anotaciones |
| `22-github-actions-gate-trivy-rbac-rojo.png` | GitHub Actions | Run 47690160884: el job `security` en rojo por los permisos RBAC excesivos |
| `23-github-actions-paso-gate-trivy-rojo.png` | GitHub Actions | El paso exacto que bloqueó: «Gate — dependencias y Dockerfile» (el detalle de los hallazgos está en `reportes/07`) |
| `24-github-actions-ci-verde-u3.png` | GitHub Actions | Run 47691128717: todos los jobs en verde después de las correcciones; aviso explícito de que Snyk se omitía porque aún no había token |
| `25-github-actions-main-snyk-verde.png` | GitHub Actions | Run 47699426600 en `main`: el job de Snyk se ejecuta de verdad (1 min 20 s), con dependencias, imagen y `snyk monitor`, en verde |
| `26-jenkins-build11-snyk-verde.png` | Jenkins | Build #11 (disparado por el cambio en el repositorio): stage «Dependencias (Snyk)» en verde y los 11 stages completos |

## Reportes (`reportes/`)

| Archivo | Contenido |
|---|---|
| `01-jenkins-build6-consola.txt` | Build #6: SonarQube *Passed* y luego la falla del despliegue (`InvalidImageName` por `${REGISTRY}` vacío) y el intento de `rollout undo` |
| `02-jenkins-build7-consola.txt` | Build #7: despliegue correcto con la cuenta `jenkins-deployer`; red y volumen `unchanged` |
| `03-jenkins-build8-consola.txt` | Build #8 (pollSCM): 51 pruebas, cobertura 86 %, Quality Gate *Passed*, Trivy 0, push y verificación de `/metrics` |
| `jenkins-artefactos-build8/` | Artefactos archivados por Jenkins: `imagen-publicada.txt` (digest), `trivy-imagen.txt`, `sbom-plataforma-guia.json` (CycloneDX) y `lcov.info` |
| `04-npm-audit-antes.txt` / `05-npm-audit-despues.txt` | `cross-spawn` CRITICAL y `minimatch` LOW → 0 vulnerabilidades |
| `06-sonarqube-resultados.txt` | Quality Gate, análisis por versión, medidas y los 15 hallazgos con su triage (exportado por API) |
| `07-trivy-gate-rbac-ci.txt` | Los 5 hallazgos KSV del gate de Trivy, con las líneas de los manifiestos |
| `08-prometheus-targets.txt` | Targets activos y su estado |
| `09-grafana-reglas-alerta.txt` | Las 7 reglas, sus consultas PromQL y su estado |
| `10-rbac-matriz-permisos.txt` | `kubectl auth can-i` de `jenkins-deployer`, kube-state-metrics y Prometheus después de las correcciones |
| `11-jenkins-build10-snyk-gate-rojo.txt` | Build #10: el gate de Snyk bloquea `uri-js@4.4.1` HIGH (SNYK-JS-URIJS-19963963) antes de construir la imagen |
| `12-snyk-resultados.txt` | Resumen legible: Snyk Open Source (3 hallazgos en `uri-js`, 1 ignorado con vencimiento) y Snyk Container (0 en 19 paquetes) |
| `12-snyk-dependencias.json` / `13-snyk-contenedor.json` | JSON originales de Snyk (artefacto `snyk-reportes` del run 47699053600); se ocultó el ID de la organización de Snyk |
| `14-jenkins-build11-consola.txt` | Build #11: Snyk con 0 hallazgos abiertos y 1 ignorado, Quality Gate *Passed* y despliegue de `fdb70a8efbad-b11` |

## Diagramas (`diagramas/`)

| Archivo | Contenido |
|---|---|
| `01-arquitectura-ci-cd-seguridad-monitoreo.mmd` / `.png` | Arquitectura completa: CI, CD, herramientas de seguridad, registro, Kubernetes y monitoreo |
| `02-flujo-monitoreo-alertas.mmd` / `.png` | Fuentes de métricas → Prometheus → Grafana → dashboard y alertas |

Las evidencias del incidente simulado (bitácora, dashboard durante y después del incidente) están en [`../../actividad-2-postmortem/evidencias/`](../../actividad-2-postmortem/evidencias/).
