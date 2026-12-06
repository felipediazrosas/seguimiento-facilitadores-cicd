# Informe postmortem y enfoque estratégico: de DevOps a MLOps

**Unidad 3 · Actividad 2 · Estudio de caso** · Diplomado en Fundamentos DevOps · Universidad de La Sabana
Autor: Luis Felipe Diaz Rosas (trabajo individual)¹ · Docente: María Fernanda Ochoa Paipilla · 6 de diciembre de 2026

> ¹ La guía plantea grupos de 2 a 3 personas. Este trabajo se realizó de forma individual, y el autor asumió los cuatro roles: redacción, investigación, análisis y edición.

---

## 1. Resumen del incidente

| Campo | Valor |
|---|---|
| Tipo | Simulación controlada (*game day*) en el clúster de la Actividad 1 |
| Escenario | Rotación de `DATA_KEY` en el Secret de Kubernetes **sin re-cifrar** los datos |
| Impacto | Plataforma fuera de servicio 3 min 21 s; se cerraron todas las sesiones |
| Detección (TTD) | 2 min 18 s, alerta de Grafana «Plataforma no disponible» |
| Restablecimiento (TTR) | 3 min 21 s |
| Pérdida de datos | Ninguna (SHA-256 idéntico al respaldo) |

**Causa raíz.** Los datos se cifran con AES-256-GCM a partir de `DATA_KEY`. Con otra clave, `bootstrap()` no autentica `usuarios.json.enc`: el proceso termina antes de escuchar y el pod entra en `CrashLoopBackOff`. El problema de fondo es de proceso: **no existe un procedimiento de rotación de claves**, y nada verifica que la clave nueva pueda leer los datos existentes.

## 2. Línea de tiempo (UTC)

Detalle completo en [`evidencias/bitacora-incidente.log`](evidencias/bitacora-incidente.log) y en las capturas 01–03.

| Hora | Evento |
|---|---|
| 19:35:11 | Se cambia la clave y se reinicia el Deployment (`Recreate` elimina el pod sano) |
| 19:36:29 | Alerta: «Contenedor reiniciándose» |
| 19:37:29 | Alerta: «Plataforma no disponible»; empieza la respuesta |
| 19:38:13 | Diagnóstico: `CrashLoopBackOff` y error de descifrado en los logs |
| 19:38:32 | Clave anterior restaurada; servicio arriba. Luego: hash verificado y login HTTP 200 |

## 3. Análisis

### ¿Qué salió bien?
- **La observabilidad detectó el problema sin intervención humana.** La alerta de reinicios llegó primero y orientó el diagnóstico.
- **El cifrado autenticado protegió los datos:** la app falla *antes* de escribir.
- **Los logs mostraron la causa en menos de un minuto.** Como señala Google, «it is more profitable to focus on speeding recovery than preventing accidents» (Murphy et al., 2018).
- **Había un respaldo de la clave**, verificable por hash.

### ¿Qué salió mal?
- **Ningún procedimiento exigía comprobar la clave** antes de aplicarla.
- **Con `Recreate` y una sola réplica, un error de configuración es una caída total**, y cada despliegue cierra todas las sesiones, porque viven en memoria.
- **Fuera del panel nadie habría recibido la alerta**: no hay canal de notificación configurado.
- **El respaldo de la clave es un archivo local**, no un gestor de secretos.

### ¿Qué aprendimos?
1. **Una clave es estado, no configuración:** cambiarla es una migración de datos.
2. **El pipeline protege solo lo que pasa por él.** El cambio se aplicó a mano, fuera de Jenkins y de sus gates.
3. **Medir convierte la intuición en decisiones.** El TTD lo domina el `for: 1m` de la alerta, un compromiso explícito entre rapidez y falsas alarmas. «Measurement is absolutely key to how both DevOps and SRE work» (Murphy et al., 2018).
4. **El enfoque *blameless* lleva a soluciones del sistema.** Preguntar «¿qué permitió el error?» produce procedimientos y validaciones; preguntar «¿quién?» solo produce la promesa de «tener más cuidado».

### ¿Qué podemos mejorar?

| # | Acción | Prioridad |
|---|---|---|
| 1 | Rotación con doble clave: leer con ambas, re-cifrar y retirar la anterior | Alta |
| 2 | *Fail fast* explícito al arrancar si `DATA_KEY` no descifra los datos | Alta |
| 3 | Secrets como código cifrado (External o Sealed Secrets), aplicados por el pipeline | Alta |
| 4 | Canal de notificación de Grafana y runbook enlazado en cada alerta | Alta |
| 5 | Sesiones y datos fuera del pod (base de datos de la U2) → `RollingUpdate` con 2 réplicas | Media |
| 6 | *Game day* trimestral, midiendo la tendencia del TTD y el TTR | Media |

## 4. Del enfoque DevOps al enfoque MLOps

Ver el mapa conceptual [`MAPA_DEVOPS_MLOPS.png`](MAPA_DEVOPS_MLOPS.png). Supongamos que la coordinación quiere **predecir qué facilitadores están en riesgo de incumplir el estándar**.

**¿Qué es MLOps?** Es el conjunto de prácticas, cultura y herramientas que lleva un producto de *machine learning* de punta a punta, combinando DevOps, ingeniería de datos y ML (Kreuzberger et al., 2023; véase Osipov, 2022). La diferencia clave: en DevOps, el mismo commit produce el mismo artefacto; en ML, el mismo código con otros datos produce otro modelo. **Los datos se vuelven un artefacto versionable.**

**¿Qué retos nuevos aparecen?**
- La reproducibilidad del entrenamiento.
- La validación de los datos.
- El *drift*: el modelo empeora mientras sigue respondiendo HTTP 200.
- Los sesgos contra grupos de facilitadores.

Sculley et al. (2015) muestran que el código del modelo es una fracción mínima del sistema: la deuda técnica se esconde en los datos y la configuración. El incidente lo anticipa: cambiar la clave invalidó los datos sin tocar el código; cambiar los datos invalidaría el modelo sin que ningún escáner lo note.

**¿Cómo se adapta el pipeline?**
- **CI:** suma pruebas de datos y entrenamiento reproducible.
- **CD:** publica en un **registro de modelos** con métricas mínimas como gate (el equivalente al Quality Gate de SonarQube) y despliega de forma gradual (*canary* o *shadow*).
- **Entrenamiento continuo:** reentrena ante el *drift*.
- **Monitoreo:** Prometheus y Grafana vigilarían también la distribución de las entradas y la precisión.

Es el principio de Humble y Farley (2010) (todo lo necesario para reproducir una versión, bajo control de versiones) extendido a los datos.

**¿Qué herramientas emergen?**
- **DVC:** versiona los datos en git.
- **MLflow:** experimentos y registro de modelos.
- **Kubeflow:** pipelines sobre Kubernetes, reutilizando el clúster de la Actividad 1.

Spotify advierte el riesgo de sumar herramientas sin una plataforma común. Su autonomía generó «fragmentation among our toolsets and engineering practices», y la resolvió con *Golden Paths* y CI/CD centralizado: pasó de 14 días a menos de 5 minutos para poner en marcha un servicio (Jernström & Palmer, 2020). La lección para un equipo pequeño es estandarizar un único camino antes de incorporar modelos.

## 5. Conclusión

El incidente no lo causó una tecnología, sino un cambio que no pasó por los controles. La observabilidad de la Actividad 1 permitió detectarlo y recuperarse en minutos, y el análisis *blameless* lo convirtió en seis acciones. Esa disciplina (versionar, medir y automatizar) es la base que MLOps necesita; sin ella, un modelo solo agregaría otra fuente de fallos silenciosos.

## Referencias

Humble, J., & Farley, D. (2010). *Continuous delivery: Reliable software releases through build, test, and deployment automation*. Addison-Wesley Professional. https://bibliosabana.primo.exlibrisgroup.com/permalink/57US_INST/1i0k585/cdi_askewsholts_vlebooks_9780321670274

Jernström, M., & Palmer, J. (2020, 27 de agosto). *How we improved developer productivity for our DevOps teams*. Spotify Engineering. https://engineering.atspotify.com/2020/08/how-we-improved-developer-productivity-for-our-devops-teams/

Kreuzberger, D., Kühl, N., & Hirschl, S. (2023). Machine learning operations (MLOps): Overview, definition, and architecture. *IEEE Access, 11*, 31866–31879. https://doi.org/10.1109/ACCESS.2023.3262138

Murphy, N. R., Fong-Jones, L., Beyer, B., Underwood, T., Nolan, L., & Rensin, D. (2018). How SRE relates to DevOps. En B. Beyer, N. R. Murphy, D. K. Rensin, K. Kawahara, & S. Thorne (Eds.), *The site reliability workbook*. O'Reilly Media. https://sre.google/workbook/how-sre-relates/

Osipov, C. (2022). *MLOps engineering at scale*. Manning Publications.

Sculley, D., Holt, G., Golovin, D., Davydov, E., Phillips, T., Ebner, D., Chaudhary, V., Young, M., Crespo, J.-F., & Dennison, D. (2015). Hidden technical debt in machine learning systems. *Advances in Neural Information Processing Systems, 28*, 2503–2511.
