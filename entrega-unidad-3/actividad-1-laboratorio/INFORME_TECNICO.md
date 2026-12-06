# Documento técnico · Unidad 3 · Actividad 1: Laboratorio técnico

**Pipeline CI/CD con seguridad y monitoreo para la plataforma «Guía de estandarización y seguimiento de facilitadores»**

Diplomado en Fundamentos DevOps · Universidad de La Sabana
Estudiante: Luis Felipe Diaz Rosas · Docente: María Fernanda Ochoa Paipilla · 6 de diciembre de 2026
Repositorio: https://github.com/felipediazrosas/seguimiento-facilitadores-cicd

---

## 1. Resumen

La Actividad 3 de la Unidad 2 dejó un CI en GitHub Actions y un CD en Jenkins que publicaba la imagen en un registro. Esta entrega cubre las tres fases que anuncia la guía:

1. **Despliegue real en Kubernetes.**
2. **Herramientas de seguridad** (SonarQube y Snyk) integradas en el pipeline.
3. **Monitoreo** con Prometheus y Grafana.

Todo se ejecutó de verdad y está respaldado por las capturas y reportes de [EVIDENCIAS/](EVIDENCIAS/README.md).

| Resultado | Evidencia |
|---|---|
| CI en verde en cada push, con gates de Trivy, npm audit y Snyk | Run [47691128717](https://github.com/felipediazrosas/seguimiento-facilitadores-cicd/actions/runs/47691128717) · captura 24 |
| CD en Jenkins: 11 stages en verde (validar → SonarQube → Snyk → construir → humo → Trivy → publicar → desplegar) | Builds #7 y #8 · capturas 14 y 15 · `reportes/02` y `03` |
| Despliegue automático en Kubernetes al detectar un commit | Build #8 «Started by an SCM change» → revisión 3 del Deployment |
| SonarQube con Quality Gate **bloqueante** | Captura 17 · `reportes/06` |
| Snyk en el CI y en Jenkins: dependencias (80) e imagen (19 paquetes), con un gate que **bloqueó un hallazgo real** | Capturas 25 y 26 · `reportes/11`–`14` |
| Prometheus con 4 fuentes de métricas en estado UP | Captura 13 · `reportes/08` |
| Grafana: dashboard de 21 paneles y 7 alertas, todo como código | Capturas 12, 19 y 20 · `reportes/09` |
| Alerta de seguridad disparada en una prueba controlada (fuerza bruta) | Capturas 19 y 20 |
| Cinco problemas reales detectados por el propio pipeline (cuatro corregidos, uno aceptado como riesgo con vencimiento) | §5 · [INFORME_SEGURIDAD.md](INFORME_SEGURIDAD.md) |

## 2. Arquitectura implementada

![Arquitectura CI/CD con seguridad y monitoreo](EVIDENCIAS/diagramas/01-arquitectura-ci-cd-seguridad-monitoreo.png)

| Capa | Componentes | Dónde está la configuración |
|---|---|---|
| Código | Node.js sin dependencias de ejecución; SPA en JavaScript; datos cifrados con AES-256-GCM | `plataforma-guia-implementacion/` |
| CI | GitHub Actions con 6 jobs (incluye la matriz Node 22/24) | `.github/workflows/ci.yml` |
| CD | Jenkins LTS configurado como código (JCasC + job-dsl), con Docker y `kubectl` | `Jenkinsfile`, `jenkins/` |
| Calidad y seguridad | SonarQube 26.10 Community (contenedor), Snyk CLI 1.1308.4, Trivy 0.76.2, npm audit, Dependabot | `jenkins/compose.yaml`, `jenkins/sonarqube-init.sh`, `sonar-project.properties`, `.github/dependabot.yml` |
| Despliegue | Kubernetes v1.36 (Docker Desktop), kustomize, namespaces con PSA `restricted` | `k8s/base/`, `k8s/jenkins-deployer.yaml`, `k8s/preparar-cluster.sh` |
| Monitoreo | Prometheus v3.16, kube-state-metrics v2.20, Grafana 13.3 | `k8s/monitoring/` |

El laboratorio corre en un solo equipo:

- **Jenkins, el registro y SonarQube** corren en Docker Compose.
- **El clúster** es el Kubernetes de Docker Desktop.
- **La plataforma y el monitoreo** viven en dos namespaces separados: `seguimiento` y `monitoreo`.

Por eso el CD usa el registro local `localhost:5000`. Publicar en Docker Hub solo requiere cambiar el parámetro `REGISTRY` y registrar la credencial; el Jenkinsfile ya lo soporta.

## 3. Flujo CI/CD

### 3.1 Integración continua (GitHub Actions)

El CI se dispara en cada push a cualquier rama, en cada PR hacia `main` y de forma manual. Todas las acciones están fijadas por SHA y los permisos son mínimos por job.

| Job | Qué hace | Gate (detiene el flujo si…) |
|---|---|---|
| `build-test` (Node 22 y 24) | `npm ci` · sintaxis · ESLint · 51 pruebas con cobertura | Falla una prueba, el lint o la cobertura de líneas queda bajo el 70 % |
| `security` | Trivy fs (secretos, CVE, configuración de Dockerfile/K8s) → SARIF en GitHub; npm audit | Hay un secreto, un HIGH/CRITICAL con corrección o un aviso *high* de npm |
| `snyk` **(nuevo)** | Snyk Open Source (dependencias) y Snyk Container (imagen); SARIF; `snyk monitor` desde `main` | Hay vulnerabilidades HIGH/CRITICAL (en la imagen, solo las que tienen actualización disponible) |
| `docker` | Construye la imagen, la prueba de humo (health, 403 al código del servidor, usuario no root), Trivy de la imagen y SBOM | La imagen tiene HIGH/CRITICAL corregibles o la prueba de humo falla |
| `sonar` | SonarCloud con Quality Gate (opcional; requiere un token del propietario) | El Quality Gate queda en *Failed* |

### 3.2 Entrega y despliegue continuos (Jenkins)

Jenkins consulta el repositorio cada 5 minutos (`pollSCM`) y ejecuta el `Jenkinsfile`. Cada imagen se etiqueta `<commit>-b<build>`, de modo que cualquier pod en ejecución se puede rastrear hasta su commit y su build.

| # | Stage | Detalle | Novedad U3 |
|---|---|---|---|
| 1 | Clonar repositorio | `checkout scm`, versión trazable, cálculo de variables propias | Corrección del build #6 (§5.4) |
| 2 | Validar (lint + pruebas + cobertura) | Contenedor `node:24-alpine`: sintaxis, ESLint y 51 pruebas; publica JUnit (tendencia en Jenkins) y `lcov.info` | ✅ |
| 3 | Análisis estático (SonarQube) | `sonar-scanner-cli` en la red del laboratorio; `sonar.qualitygate.wait=true` hace el gate **bloqueante** | ✅ |
| 4 | Dependencias (Snyk) | `snyk test --severity-threshold=high` en contenedor; se omite con aviso si no hay token | ✅ |
| 5 | Construir imagen Docker | Multi-stage; runtime sin npm, usuario no root, etiquetas OCI con el commit | — |
| 6 | Prueba de humo del contenedor | Contenedor efímero de solo lectura y sin capacidades; clave efímera oculta del log | — |
| 7 | Escaneo de seguridad (Trivy) | Tabla, SBOM CycloneDX y gate HIGH/CRITICAL | — |
| 8 | Publicar imagen en el registro | `docker push` y digest inmutable en `imagen-publicada.txt` | — |
| 9 | Desplegar (Kubernetes) | Overlay de kustomize con la imagen exacta · `rollout status` · verificación de `/api/health` y de que `/metrics` publique **la versión recién desplegada** | ✅ (antes opcional, ahora por defecto) |
| — | `post` | Si el fallo ocurre después de iniciar el despliegue: `kubectl rollout undo` | — |

**Ejecuciones reales de esta unidad:**

| Build | Disparo | Resultado | Qué demuestra |
|---|---|---|---|
| #6 | Manual | ❌ en «Desplegar» | Un defecto real del pipeline, detectado por `rollout status` (§5.4) |
| #7 | Manual | ✅ 61 s | Primer despliegue correcto en Kubernetes con la cuenta de mínimo privilegio |
| #8 | **pollSCM (cambio en el repositorio)** | ✅ 90 s | Flujo completamente automático: commit → análisis → imagen → producción del laboratorio |
| #9 | Manual, sobre `main` tras fusionar el PR #4 | ✅ 97 s | Despliegue de `main`. Se lanzó a mano porque el polling no detectó el cambio después de cambiar la rama vigilada |
| #10 | Manual, recién configurado `SNYK_TOKEN` | ❌ en «Dependencias (Snyk)» | El gate de Snyk bloqueó `uri-js` HIGH antes de construir la imagen (§5.5) |
| #11 | **pollSCM** (PR #5 fusionado) | ✅ 135 s | Snyk en verde con la política, desplegado `fdb70a8efbad-b11` |

## 4. Herramientas utilizadas y justificación

| Herramienta (versión) | Rol | Por qué esta y no otra |
|---|---|---|
| GitHub Actions | CI | La exige la guía; está junto al código, es gratis para repos públicos y se integra con Code Scanning (SARIF) |
| Jenkins LTS 2.580.2 + JCasC | CD | La exige la guía. JCasC evita la configuración manual: el Jenkins completo (job, credenciales, variables) se reconstruye desde `jenkins/` |
| SonarQube 26.10 Community | SAST, calidad, cobertura y Quality Gate | La nombra la guía; corre en contenedor sin cuenta externa (recomendación de la guía). SonarCloud queda como alternativa en el CI |
| Snyk CLI 1.1308.4 | SCA de dependencias e imagen | La nombra la guía. Se instala la CLI con la versión **fijada**: la acción oficial usa la imagen `snyk/snyk:node` sin versión, lo que rompería la reproducibilidad |
| Trivy 0.76.2 | Secretos, CVE e IaC | Ya estaba en la U2. En esta unidad detectó 5 permisos excesivos en los manifiestos nuevos (§5.1) |
| Prometheus v3.16 | Recolección de métricas | La nombra la guía. Modelo *pull* y descubrimiento de pods por anotaciones |
| kube-state-metrics v2.20 | Estado de pods y Deployments | Necesario para «estado de pods», que pide la guía |
| Grafana 13.3 | Dashboards y alertas | La nombra la guía. Datasource, dashboard y alertas **provisionados** (versionados en git) |
| Kubernetes v1.36 + kustomize | Orquestación | Fase anunciada por la guía. Kustomize viene con kubectl: no se agrega Helm |
| Docker Compose | Laboratorio local | Levanta Jenkins, el registro y SonarQube con un comando |

**Por qué no se usó Helm (`kube-prometheus-stack`):** Helm instala decenas de componentes (Alertmanager, node-exporter, operadores) que el laboratorio no necesita, y algunos, como node-exporter, exigen pods privilegiados que violan el perfil `restricted`. Con manifiestos propios (unas 630 líneas de YAML en `k8s/monitoring/`, más el JSON del dashboard) cada permiso es visible y revisable, y el gate de Trivy pudo auditarlos (§5.1). Esta decisión sigue el enfoque del proyecto de referencia de la docente, pero corrige sus huecos: el dashboard y las alertas son código, la contraseña de Grafana está en un Secret y el RBAC es de mínimo privilegio.

## 5. Evidencia de seguridad

El detalle de cada hallazgo, su triage y las recomendaciones está en **[INFORME_SEGURIDAD.md](INFORME_SEGURIDAD.md)**. Esta sección resume lo que el pipeline **detectó y bloqueó por sí mismo** durante el laboratorio, que es la mejor evidencia de que los controles funcionan.

### 5.1 Trivy bloqueó permisos excesivos en Kubernetes (CI run 47690160884)
Los manifiestos nuevos tenían 5 hallazgos HIGH/CRITICAL, y el job `security` quedó en rojo (capturas 22 y 23, `reportes/07`). Se corrigieron sin ignorarlos:

| Hallazgo | Problema | Corrección |
|---|---|---|
| KSV-0041 (CRITICAL) | kube-state-metrics podía listar Secrets | Su ClusterRole cubre solo los 7 recursos que expone |
| KSV-0047 (HIGH) | Prometheus tenía `nodes/proxy` (permite escalar privilegios) | cAdvisor se lee directo del kubelet con `nodes/metrics` |
| KSV-0053 (HIGH) | Jenkins podía ejecutar comandos en los pods (`pods/exec`) | La verificación se hace por el proxy del Service (solo lectura y limitado a ese Service) |
| KSV-0056 ×2 (HIGH) | Jenkins podía modificar Services y NetworkPolicies | **Separación de funciones:** el administrador crea red, volumen y namespace (`k8s/preparar-cluster.sh`); Jenkins solo los lee |

La matriz final de permisos verificada con `kubectl auth can-i` está en `reportes/10`. Jenkins puede actualizar el Deployment y su ConfigMap. No puede leer Secrets, modificar la red, borrar el namespace ni tocar `monitoreo` o `kube-system`.

### 5.2 npm audit bloqueó una vulnerabilidad CRITICAL nueva (CI run 47690959420)
`cross-spawn` 7.0.6 (GHSA-ghv9-86vm-4v8m, inyección de comandos) llega como dependencia transitiva de ESLint. En la U2 no existía el aviso: se publicó después. El gate lo detuvo, `npm audit fix` actualizó solo el lockfile y el CI volvió a verde (`reportes/04` y `05`). Es el caso exacto para el que existe el SCA continuo: el código no cambió, pero el riesgo sí.

### 5.3 SonarQube
- **Quality Gate:** *Passed* en los 3 análisis (builds #6, #7 y #8).
- **Hallazgos:** 15. De ellos, 3 de seguridad se revisaron en el código y se marcaron como falsos positivos, con su justificación registrada en SonarQube. Los 12 de confiabilidad (promesas sin manejar en el frontend) quedan como recomendaciones.
- **Calificaciones:** seguridad A, mantenibilidad A, confiabilidad C. La cobertura total es del 36 %, porque las pruebas cubren el servidor (86 %) y no el frontend.

Detalle en `reportes/06` y capturas 17 y 18.

### 5.4 Defecto del propio pipeline (build #6)
En el primer build tras cambiar los parámetros del Jenkinsfile, Jenkins entrega `params.*` a Groovy pero **no los exporta al shell**. Por eso `${REGISTRY}` quedó vacío y Kubernetes recibió la imagen `/plataforma-guia:…`, un nombre inválido. Así se comportó el pipeline:

- `rollout status` falló a los 180 s.
- El `post` intentó el `rollout undo`, pero no había una revisión anterior a la cual volver.

La corrección copia los parámetros a variables propias en el stage 1. Los builds #7 y #8 lo validan.

### 5.5 Snyk bloqueó una vulnerabilidad sin corrección (build #10 y CI run 47698711065)
- **Qué encontró:** al configurar el token, Snyk detectó `uri-js@4.4.1` (HIGH, bucle infinito), que llega por `eslint > ajv@6`. **Ni npm audit ni Trivy lo reportaban.**
- **Por qué no se podía corregir:** no existe versión corregida, la dependencia es solo de desarrollo y no llega a la imagen.
- **Decisión:** se registró como riesgo aceptado en `.snyk`, limitado a ese ID y con vencimiento el 2027-01-06, en lugar de debilitar el gate (PR #5).
- **Resultado:** el build #11 y el CI de `main` volvieron a verde, y Snyk Container reporta 0 vulnerabilidades en la imagen.

Detalle en `INFORME_SEGURIDAD.md` §4.

### 5.6 Endurecimiento que se mantiene
- **Secretos fuera del repositorio:** `DATA_KEY`, las contraseñas de Grafana y SonarQube, los tokens y el kubeconfig viven en Secrets o en archivos ignorados por git.
- **Escaneo de secretos:** el gate de Trivy busca secretos en cada push.
- **Pods endurecidos:** no root, raíz de solo lectura, sin capacidades, `seccomp RuntimeDefault` y PSA `restricted` en los dos namespaces.
- **Métricas sin datos personales:** `/metrics` solo usa rutas plantilla, nunca IDs ni usuarios (lo verifican las pruebas).

## 6. Despliegue en Kubernetes

| Objeto | Namespace | Quién lo gestiona |
|---|---|---|
| Namespace, PVC de datos, Service, NetworkPolicy | `seguimiento` | Administrador (`k8s/preparar-cluster.sh`) |
| Secret `plataforma-guia-secrets` | `seguimiento` | Administrador, fuera de git |
| Deployment y ConfigMap de la plataforma | `seguimiento` | Jenkins (cuenta `jenkins-deployer`) |
| Prometheus, kube-state-metrics, Grafana y su configuración | `monitoreo` | Administrador (`kubectl apply -k k8s/monitoring`) |

- **Una réplica con estrategia `Recreate`:** las sesiones viven en memoria y los datos en un volumen `ReadWriteOnce`. El costo es una breve indisponibilidad en cada despliegue, visible en el panel de réplicas (captura 21) y analizada en la reflexión (§9) y en el postmortem de la Actividad 2.
- **Rollback:** el Deployment guarda 5 revisiones; `kubectl rollout history` muestra la versión `<commit>-b<build>` de cada una.
- **Limitación:** no se verificó si la NetworkPolicy se aplica en la práctica en Docker Desktop. El manifiesto es válido (kubeconform), pero su efecto depende del plugin de red del clúster.

## 7. Monitoreo con Prometheus y Grafana

![Flujo de monitoreo y alertas](EVIDENCIAS/diagramas/02-flujo-monitoreo-alertas.png)

### 7.1 Métricas
| Fuente | Métricas clave | Uso |
|---|---|---|
| `/metrics` de la app (nuevo, `server/metrics.js`, sin dependencias, activado con `METRICS=1`) | `plataforma_http_requests_total{method,route,status}`, histograma `plataforma_http_request_duration_seconds`, `plataforma_sesiones_activas`, `plataforma_build_info{version}`, CPU y memoria del proceso | Método RED: tasa, errores y duración |
| cAdvisor (kubelet) | `container_cpu_usage_seconds_total`, `container_memory_working_set_bytes` y sus límites | Uso de CPU y memoria por pod |
| kube-state-metrics | `kube_pod_status_phase`, `kube_pod_status_ready`, reinicios, réplicas disponibles | Estado de los pods |

**Cardinalidad acotada:** las rutas se etiquetan como plantilla (`/api/nov/:id`) y las desconocidas se agrupan en `/api/otra`. Cinco pruebas automáticas verifican el formato, el histograma y la ausencia de datos personales.

**Hallazgo durante la implementación:** con el runtime de Docker Desktop (cri-dockerd), cAdvisor no entrega series por contenedor, solo por pod. Por eso las consultas usan las series de pod (`container=""`), que existen en cualquier runtime y hacen el dashboard portable.

### 7.2 Dashboard «Plataforma Guía · Operación» (captura 12)
Tiene 21 paneles en 4 filas:

1. **Estado del servicio:** disponibilidad, pods listos, reinicios, versión desplegada, sesiones y cifrado.
2. **Recursos:** CPU y memoria por pod contra su límite, y por namespace.
3. **Tráfico RED:** peticiones por código, % de errores 5xx, latencia p50/p95/p99, peticiones por ruta e inicios de sesión fallidos.
4. **Estado de los pods:** tabla de fases y réplicas disponibles.

Los despliegues aparecen como **anotaciones** (bandas moradas), lo que permite correlacionar cada cambio de versión con su efecto.

### 7.3 Alertas (código en `k8s/monitoring/grafana/alertas.yaml`)
| Alerta | Condición | Severidad |
|---|---|---|
| Plataforma no disponible | `up` < 1 durante 1 min | crítica |
| Tasa de errores 5xx alta | > 5 % durante 2 min | crítica |
| Latencia p95 alta | > 500 ms durante 5 min | advertencia |
| Contenedor reiniciándose | ≥ 1 reinicio en 10 min | advertencia |
| CPU cerca del límite | > 80 % del límite durante 5 min | advertencia |
| Memoria cerca del límite | > 85 % del límite durante 5 min (riesgo de OOMKill) | advertencia |
| Posible fuerza bruta en el login | > 10 fallos (401/429) por minuto durante 2 min | advertencia · seguridad |

**Pruebas reales de las alertas:**
- **Fuerza bruta:** con `scripts/generar-trafico.js --fuerza-bruta`, los fallos subieron a 80 por minuto y la alerta pasó de *Pending* a *Firing* (capturas 19 y 20).
- **Disponibilidad:** en el incidente simulado de la Actividad 2, «Contenedor reiniciándose» y «Plataforma no disponible» se dispararon a los 78 s y a los 138 s, y se resolvieron solas al restablecer el servicio.

## 8. Pendientes que dependen del propietario

| Pendiente | Qué falta | Cómo completarlo |
|---|---|---|
| Revisar la excepción de `uri-js` | Fecha: antes del 2027-01-06 | Actualizar si ESLint migra a `ajv@8`, o renovar la excepción con una nueva justificación en `plataforma-guia-implementacion/.snyk` |
| Canal de notificación de alertas | Correo, Teams o Slack del equipo | Grafana → *Alerting → Contact points* (o provisionarlo en `k8s/monitoring/grafana/`) |
| SonarCloud en el CI y Docker Hub | Cuentas del propietario | Igual que en la U2 (`entrega-actividad-3/MATRIZ_CUMPLIMIENTO.md` §3) |

## 9. Reflexión sobre la eficiencia operativa

**El ciclo se acortó y quedó medido.**
- En la U2, publicar una versión terminaba en un registro. Ahora un commit en `main` llega validado, analizado, escaneado y desplegado en unos 4 minutos y medio: hasta 3 minutos de espera del `pollSCM` y 90 s de pipeline (build #8).
- Lo que antes exigía pasos manuales (verificar que la versión correcta quedó corriendo, revisar si el pod arrancó) ahora lo confirma el propio pipeline. Comprueba que `/metrics` publique el `build_info` de **esa** versión antes de declarar el éxito.
- La métrica de *lead time* de DORA deja de ser una estimación: se lee en el historial de Jenkins.

**La automatización encontró lo que una revisión humana habría dejado pasar.** En un solo día, el pipeline detuvo cinco problemas reales:
- Permisos de Kubernetes excesivos, que yo mismo escribí.
- Una vulnerabilidad CRITICAL publicada después de la U2.
- Una vulnerabilidad sin corrección que solo Snyk vio.
- Un defecto del propio Jenkinsfile.
- Una configuración de JCasC que no se aplicaba (el volumen de Jenkins conservaba una copia vieja de `casc.yaml`).

Ninguno llegó a producción. El caso de Snyk enseña además algo sobre la eficiencia: no todo hallazgo se puede corregir, y un gate sin un mecanismo de excepción documentada termina desactivado. La excepción con vencimiento mantiene el flujo sin perder el control. Ahí está la eficiencia que importa: encontrar los errores cuando corregirlos cuesta minutos y no un incidente. A la vez, el gate de Trivy mostró un costo: cada control nuevo puede bloquear el flujo, y hay que corregir la causa en lugar de silenciar la regla. Aquí se corrigieron los 5 hallazgos, aunque ignorarlos habría sido más rápido.

**El monitoreo cambia la conversación de «¿funciona?» a «¿cuánto tardamos en saberlo?».**
- En el incidente simulado, la alerta de disponibilidad tardó 2 min 18 s (TTD) y el servicio se restableció en 3 min 21 s (TTR).
- El TTD lo imponen los `for:` de las alertas, una decisión explícita entre falsas alarmas y rapidez.
- El panel de réplicas mostró además un costo que antes era invisible: con `Recreate`, **cada despliegue es una breve caída y cierra todas las sesiones**. Desplegar con más frecuencia sin resolver esto empeoraría la experiencia de los facilitadores.
- La mejora de fondo es arquitectónica (sesiones y datos fuera del pod, que la Actividad 2 de la U2 ya proponía con la base de datos institucional). La observabilidad es lo que convirtió esa deuda en un dato.

**Reproducibilidad como eficiencia.** Jenkins (JCasC), las credenciales, el dashboard, las alertas y los permisos son archivos versionados. Reconstruir el laboratorio desde cero toma una docena de comandos (§10), y cualquier cambio pasa por el mismo pipeline y la misma revisión que el código. El costo es mayor complejidad inicial (unas 1 900 líneas de configuración, sin contar el JSON del dashboard); se justifica porque cada línea se puede revisar, probar y revertir.

## 10. Cómo reproducir el laboratorio

```bash
# 1. Laboratorio Jenkins + registro + SonarQube
cd jenkins && cp .env.example .env          # completar JENKINS_ADMIN_PASSWORD y REPO_URL
docker compose up -d --build
./sonarqube-init.sh                          # contraseña de admin y token (sin mostrarlos)

# 2. Clúster (Docker Desktop → Settings → Kubernetes → Enable)
./k8s/preparar-cluster.sh                    # infraestructura + cuenta jenkins-deployer + kubeconfig
kubectl -n seguimiento create secret generic plataforma-guia-secrets \
  --from-literal=DATA_KEY=<clave> --from-literal=ADMIN_USER=<usuario> --from-literal=ADMIN_PASS=<contraseña>
kubectl apply -f k8s/monitoring/namespace.yaml
kubectl -n monitoreo create secret generic grafana-admin \
  --from-literal=admin-user=admin --from-literal=admin-password=<contraseña>
kubectl apply -k k8s/monitoring
cd jenkins && docker compose up -d --build jenkins   # registra el kubeconfig como credencial

# 3. Ejecutar el CD (o esperar el pollSCM) y abrir el monitoreo
kubectl -n monitoreo port-forward svc/grafana 3000:3000        # http://localhost:3000
kubectl -n seguimiento port-forward svc/plataforma-guia 8090:8080
BASE_URL=http://localhost:8090 ADMIN_USER=... ADMIN_PASS=... node scripts/generar-trafico.js --minutos 10
```

## 11. Referencias

- Google. (2016). *Monitoring distributed systems*. En *Site reliability engineering*. O'Reilly. https://sre.google/sre-book/monitoring-distributed-systems/
- Humble, J., & Farley, D. (2010). *Continuous delivery: Reliable software releases through build, test, and deployment automation*. Addison-Wesley Professional.
- Kubernetes Authors. (2026). *Pod Security Standards* y *Using RBAC authorization*. https://kubernetes.io/docs/
- Prometheus Authors. (2026). *Instrumentation best practices*. https://prometheus.io/docs/practices/instrumentation/
- SonarSource. (2026). *Quality gates*. https://docs.sonarsource.com/sonarqube-community-build/
- Snyk. (2026). *Snyk CLI documentation*. https://docs.snyk.io/snyk-cli
