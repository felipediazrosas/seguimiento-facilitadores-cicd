# Unidad 3 · Actividad 2: Informe de estudio de caso con enfoque estratégico

**Simulación de incidente + análisis postmortem + comparación DevOps vs. MLOps**
Diplomado en Fundamentos DevOps · Universidad de La Sabana
Autor: Luis Felipe Diaz Rosas (trabajo individual) · Docente: María Fernanda Ochoa Paipilla · 6 de diciembre de 2026

| Pide la guía | Dónde está |
|---|---|
| Documento tipo postmortem con hallazgos y recomendaciones (qué salió bien, qué salió mal, qué aprendimos, qué podemos mejorar) | [INFORME_POSTMORTEM.md](INFORME_POSTMORTEM.md) §1–§3 |
| Mapa conceptual o presentación breve que compare DevOps y MLOps | [MAPA_DEVOPS_MLOPS.png](MAPA_DEVOPS_MLOPS.png) (fuente editable: [diagramas/mapa-devops-mlops.html](diagramas/mapa-devops-mlops.html)) e informe §4 |
| Qué es MLOps, los retos nuevos, cómo se adapta el pipeline y qué herramientas emergen (MLflow, Kubeflow, DVC) | Informe §4 y mapa |
| Lecturas obligatorias citadas (Google SRE, Spotify Engineering, Osipov, Humble y Farley) en formato APA | Informe, sección *Referencias* |
| Extensión de hasta 1000 palabras | 954 palabras, sin contar el encabezado ni las referencias |

## El incidente

Es una simulación controlada (*game day*) sobre el clúster real de la Actividad 1: la rotación de `DATA_KEY` sin re-cifrar los datos.

- Se detectó por alertas de Grafana en **2 min 18 s**.
- El servicio se restableció en **3 min 21 s**.
- No hubo pérdida de datos, verificada por hash.

Antes de inyectar la falla se respaldaron los datos, y la bitácora registra cada paso con su hora UTC.

| Evidencia | Contenido |
|---|---|
| [`evidencias/bitacora-incidente.log`](evidencias/bitacora-incidente.log) | Bitácora con hora UTC: inyección, alertas, diagnóstico (`CrashLoopBackOff`, error de descifrado), mitigación, verificación de integridad y resolución |
| [`evidencias/01-dashboard-durante-incidente.png`](evidencias/01-dashboard-durante-incidente.png) | Dashboard de Grafana durante la caída |
| [`evidencias/02-alertas-firing-durante-incidente.png`](evidencias/02-alertas-firing-durante-incidente.png) | «Plataforma no disponible» y «Contenedor reiniciándose» en *Firing* |
| [`evidencias/03-dashboard-incidente-completo.png`](evidencias/03-dashboard-incidente-completo.png) | Ventana completa: caída de réplicas, 3 reinicios y recuperación |

## Nota sobre el trabajo en grupo

La guía plantea grupos de 2 a 3 integrantes con roles de redacción, investigación, análisis y edición. Este trabajo se realizó de forma individual, y el autor asumió los cuatro roles.
