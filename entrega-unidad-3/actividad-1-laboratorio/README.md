# Unidad 3 · Actividad 1: Laboratorio técnico

**Pipeline CI/CD con seguridad (SonarQube, Snyk) y monitoreo (Prometheus, Grafana)**
Diplomado en Fundamentos DevOps · Universidad de La Sabana
Estudiante: Luis Felipe Diaz Rosas · Docente: María Fernanda Ochoa Paipilla · 6 de diciembre de 2026

| Entregable de la guía | Dónde está |
|---|---|
| Enlace al repositorio | https://github.com/felipediazrosas/seguimiento-facilitadores-cicd |
| Capturas del pipeline en ejecución (CI y CD) | [EVIDENCIAS/capturas/](EVIDENCIAS/capturas/): 14–16 y 26 (Jenkins), 22–25 (GitHub Actions) |
| Capturas del dashboard de Grafana | Capturas 12, 19, 20 y 21 |
| Informe de seguridad | [INFORME_SEGURIDAD.md](INFORME_SEGURIDAD.md) |
| Documento técnico (flujo, herramientas, evidencias, reflexión) | [INFORME_TECNICO.md](INFORME_TECNICO.md) |
| Configuración de CI, CD, Kubernetes, seguridad y monitoreo | [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) · [`Jenkinsfile`](../../Jenkinsfile) · [`jenkins/`](../../jenkins/) · [`k8s/`](../../k8s/) · [`sonar-project.properties`](../../sonar-project.properties) |

## Cómo leer esta entrega

1. **[INFORME_TECNICO.md](INFORME_TECNICO.md):** el documento técnico completo. **Empezar aquí.**
2. **[INFORME_SEGURIDAD.md](INFORME_SEGURIDAD.md):** los resultados de SonarQube, Trivy, npm audit y Snyk, el triage y las recomendaciones.
3. **[MATRIZ_CUMPLIMIENTO.md](MATRIZ_CUMPLIMIENTO.md):** cada requisito, entregable y criterio de la rúbrica con su evidencia.
4. **[EVIDENCIAS/](EVIDENCIAS/README.md):** 15 capturas, 14 reportes, los artefactos de Jenkins y 2 diagramas.

## Resultado

- **CI:** se ejecuta en cada push y PR, y sus gates de seguridad detuvieron tres problemas reales (RBAC, una CVE nueva y una vulnerabilidad sin corrección que solo vio Snyk).
- **CD:** Jenkins validó, analizó con SonarQube, construyó, escaneó, publicó y **desplegó en Kubernetes** sin intervención al detectar un commit (build #8).
- **Monitoreo:** Prometheus y Grafana muestran CPU, memoria, estado de pods y tráfico, con 7 alertas probadas en situaciones reales.
- **Snyk:** activo en el CI y en Jenkins, con 0 vulnerabilidades HIGH/CRITICAL abiertas en las dependencias y en la imagen, y un riesgo aceptado con vencimiento (`uri-js`, sin corrección).
