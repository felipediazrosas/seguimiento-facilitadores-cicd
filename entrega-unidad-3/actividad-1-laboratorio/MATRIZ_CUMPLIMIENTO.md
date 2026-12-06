# Matriz de cumplimiento · Unidad 3 · Actividad 1

Esta matriz relaciona cada requisito de la *Guía de actividades U3* (Actividad 1, laboratorio técnico) con su implementación y su evidencia real. Repositorio: https://github.com/felipediazrosas/seguimiento-facilitadores-cicd

## 1. Objetivo del laboratorio

| ID | Requisito de la guía | Implementación | Evidencia | Estado |
|---|---|---|---|---|
| L1 | Pipeline CI/CD funcional (GitHub Actions + Jenkins) | CI de 6 jobs; CD de 9 stages + `post` que despliega en Kubernetes | Capturas 14, 15 y 24; `reportes/02`–`03` | ✅ |
| L2a | SonarQube: análisis estático de código | Contenedor SonarQube 26.10 y stage con Quality Gate bloqueante; triage documentado | Capturas 17 y 18; `reportes/06` | ✅ |
| L2b | Snyk: vulnerabilidades en dependencias | Job `snyk` del CI (dependencias + imagen, SARIF, monitor) y stage de Jenkins | Capturas 25 y 26; `reportes/11`–`14`; gate en rojo por `uri-js` HIGH y luego en verde con la política | ✅ |
| L3a | Prometheus: recolección de métricas | App instrumentada (`/metrics`), cAdvisor, kube-state-metrics | Captura 13; `reportes/08` | ✅ |
| L3b | Grafana: visualización en dashboards | Dashboard provisionado de 21 paneles | Captura 12 | ✅ |
| L4 | Implementación real en Kubernetes (fase anunciada por la guía) | Namespaces con PSA restricted, cuenta de mínimo privilegio, despliegue por Jenkins | Build #8; captura 15; `reportes/10` | ✅ |

## 2. Entregables

| ID | Entregable | Dónde | Estado |
|---|---|---|---|
| E1 | Repositorio funcional con código fuente | `plataforma-guia-implementacion/` | ✅ |
| E2 | Configuración de CI (`ci.yml`) y CD (`Jenkinsfile`) | `.github/workflows/ci.yml`, `Jenkinsfile`, `jenkins/` | ✅ |
| E3 | Archivos de despliegue para Kubernetes | `k8s/base/`, `k8s/jenkins-deployer.yaml`, `k8s/preparar-cluster.sh` | ✅ |
| E4 | Configuración de seguridad y monitoreo | `sonar-project.properties`, `jenkins/sonarqube-init.sh`, job `snyk`, `.github/dependabot.yml`, `k8s/monitoring/` | ✅ |
| E5 | Dashboard activo con métricas clave (CPU, memoria, estado de pods) | Paneles de CPU y memoria por pod contra su límite, fases de pods y réplicas | Captura 12 | ✅ |
| E6 | Capturas o enlace al dashboard de Grafana | Capturas 12, 19, 20 y 21; el JSON del dashboard está versionado | ✅ |
| E7 | Informe de seguridad: resultados de SonarQube y/o Snyk, vulnerabilidades y recomendaciones | [INFORME_SEGURIDAD.md](INFORME_SEGURIDAD.md) | ✅ SonarQube, Snyk, Trivy y npm audit |

## 3. Instrucciones de entrega

| Instrucción | Dónde | Estado |
|---|---|---|
| Enlace al repositorio de GitHub | https://github.com/felipediazrosas/seguimiento-facilitadores-cicd | ✅ |
| Capturas del pipeline en ejecución (CI y CD) | Capturas 14–16 y 22–26 | ✅ |
| Capturas del dashboard de Grafana | Capturas 12, 19, 20 y 21 | ✅ |
| Capturas o archivo del informe de seguridad | `INFORME_SEGURIDAD.md`, capturas 17, 18, 25 y 26, `reportes/04`–`07` y `10`–`13` | ✅ |
| Documento técnico: flujo CI/CD | [INFORME_TECNICO.md](INFORME_TECNICO.md) §3 | ✅ |
| Documento técnico: herramientas y justificación | §4 | ✅ |
| Documento técnico: evidencia de seguridad y monitoreo | §5 y §7 | ✅ |
| Documento técnico: reflexión sobre eficiencia operativa | §9 | ✅ |

## 4. Recomendaciones de la guía

| Recomendación | Cómo se atendió |
|---|---|
| Usar contenedores para SonarQube, Prometheus y Grafana | SonarQube en Docker Compose; Prometheus y Grafana como pods de Kubernetes |
| Configurar alertas básicas en Grafana | 7 alertas provisionadas como código; la de fuerza bruta y la de disponibilidad se dispararon en pruebas reales |
| Documentar cómo se integran las herramientas en el pipeline | `INFORME_TECNICO.md` §2–§4 y diagramas 01 y 02 |
| Priorizar la automatización y la reutilización de configuraciones | JCasC, kustomize, dashboard y alertas como código, `sonarqube-init.sh`, `preparar-cluster.sh` y `generar-trafico.js` |

## 5. Rúbrica (total 5,0)

| Criterio (peso) | Descriptor «Excelente» | Cómo se cumple |
|---|---|---|
| Configura y ejecuta pipelines con GitHub Actions y Jenkins (1,0) | Pipeline completo, funcional y automatizado | CI en cada push y PR; CD disparado por un cambio en el repositorio y desplegado en Kubernetes sin intervención (build #8) |
| Integra SonarQube y/o Snyk con resultados visibles (1,0) | Integración completa, con análisis y recomendaciones | SonarQube y Snyk bloqueantes en los dos pipelines, con resultados visibles, triage, un riesgo aceptado con vencimiento y recomendaciones priorizadas |
| Configura Prometheus y Grafana (0,5) | Dashboard activo con métricas clave y alertas básicas | 21 paneles (CPU, memoria, pods, RED) y 7 alertas probadas |
| Explica el flujo, las herramientas, las evidencias y la reflexión (0,5) | Documentación clara y estructurada, con reflexión profunda | `INFORME_TECNICO.md` (11 secciones) e `INFORME_SEGURIDAD.md` |
| Repositorio organizado, funcional y accesible (2,0) | Completo, con código, configuraciones y evidencias | Repositorio público, configuración reproducible y evidencias en `entrega-unidad-3/` |

## 6. Diferencias registradas con la guía

| # | Diferencia | Decisión |
|---|---|---|
| D1 | La guía no exige ejecutar Kubernetes en la nube | Se usó el Kubernetes de Docker Desktop: es real, gratuito y suficiente para demostrar el despliegue |
| D2 | La guía sugiere «Docker o Helm» | Docker para SonarQube; manifiestos propios en lugar de Helm, justificado en `INFORME_TECNICO.md` §4 |
| D3 | Snyk necesita una cuenta personal | El propietario creó la cuenta y el token; los resultados son reales (builds #10–#11, runs 47698711065, 47699053600 y 47699426600) |
