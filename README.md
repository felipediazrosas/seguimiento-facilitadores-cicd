# Plataforma de seguimiento operativo · CI/CD, seguridad y monitoreo

[![CI](https://github.com/felipediazrosas/seguimiento-facilitadores-cicd/actions/workflows/ci.yml/badge.svg)](https://github.com/felipediazrosas/seguimiento-facilitadores-cicd/actions/workflows/ci.yml)

Repositorio de los laboratorios del Diplomado en Fundamentos DevOps (Universidad de La Sabana). Contiene el código de la aplicación web **«Guía de estandarización y seguimiento de facilitadores»** y su ciclo de vida DevOps completo:

| Pieza | Herramienta | Archivo | Propósito |
|---|---|---|---|
| **CI** | GitHub Actions | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | Probar, analizar y validar cada push o pull request (Trivy, npm audit, Snyk) |
| **CD** | Jenkins | [`Jenkinsfile`](Jenkinsfile) | Validar, analizar con SonarQube y Snyk, construir, escanear, publicar y **desplegar en Kubernetes** |
| **Despliegue** | Kubernetes + kustomize | [`k8s/`](k8s/) | Namespaces con PSA `restricted`, cuenta de despliegue de mínimo privilegio |
| **Monitoreo** | Prometheus + Grafana | [`k8s/monitoring/`](k8s/monitoring/) | Métricas de la app y del clúster, dashboard y 7 alertas como código |

| Entrega | Documentación |
|---|---|
| Unidad 2 · Actividad 3: estructura de los pipelines CI/CD | [`entrega-actividad-3/`](entrega-actividad-3/README.md) |
| Unidad 3 · Actividad 1: laboratorio con seguridad y monitoreo | [`entrega-unidad-3/actividad-1-laboratorio/`](entrega-unidad-3/actividad-1-laboratorio/README.md) |
| Unidad 3 · Actividad 2: postmortem y DevOps vs. MLOps | [`entrega-unidad-3/actividad-2-postmortem/`](entrega-unidad-3/actividad-2-postmortem/README.md) |

## La aplicación

Aplicación web de seguimiento operativo del Área de Implementación de Unisabana e-Learning:

- **Coordinación** ve la carga del equipo, envía indicaciones y administra usuarios.
- **Cada facilitador** gestiona su checklist diario, sus cursos, sus novedades y sus tareas de cierre.

La aplicación importa y exporta el Excel de programación dentro del navegador.

| Capa | Tecnología |
|---|---|
| Interfaz | HTML, CSS y JavaScript sin frameworks (`index.html`, `js/`, `css/`) |
| Servidor y API REST | Node.js (≥ 22) **sin dependencias de ejecución** (`server/server.js`) |
| Persistencia | Archivos JSON cifrados con AES-256-GCM (`DATA_DIR`) |
| Seguridad | scrypt, cookie HttpOnly/SameSite=Strict, permisos por rol en el servidor |
| Observabilidad | `/metrics` en formato Prometheus (`server/metrics.js`, se activa con `METRICS=1`) |

## Flujo CI/CD

```mermaid
flowchart LR
    DEV[Desarrollador] -->|push / PR| GH[(GitHub)]
    GH --> CI
    subgraph CI[CI · GitHub Actions]
      direction TB
      BT[build-test · Node 22 y 24<br/>ESLint · 51 pruebas · cobertura ≥ 70 %]
      SEC[security · Trivy + npm audit]
      SNYK[snyk · dependencias + imagen]
      DK[docker · smoke test + Trivy + SBOM]
      SQ[sonar · SonarCloud opcional]
    end
    GH -->|pollSCM| CD
    subgraph CD[CD · Jenkins]
      direction TB
      C1[Clonar] --> C2[Validar · JUnit · lcov]
      C2 --> C3[SonarQube · Quality Gate]
      C3 --> C4[Snyk]
      C4 --> C5[Construir imagen]
      C5 --> C6[Prueba de humo]
      C6 --> C7[Trivy + SBOM]
      C7 --> C8[Publicar en el registro]
      C8 --> C9[Desplegar en Kubernetes]
    end
    C9 --> K8S[(Kubernetes · seguimiento)]
    K8S -->|/metrics| PROM[Prometheus]
    PROM --> GRAF[Grafana · dashboard + alertas]
```

### CI: GitHub Actions (`ci.yml`)

Se ejecuta en cada **push** (cualquier rama y tags `v*`) y en cada **pull request** hacia `main`.

| Job | Pasos | ¿Bloquea? |
|---|---|---|
| `build-test` (Node 22 y 24) | Checkout → `npm ci` → sintaxis → ESLint → pruebas con cobertura (umbral 70 %) | Sí |
| `security` | Trivy fs (vulnerabilidades, secretos, configuración de Docker y Kubernetes) → SARIF → gates → `npm audit` | Sí |
| `snyk` | Snyk Open Source y Snyk Container → SARIF → gates HIGH/CRITICAL → `snyk monitor` desde `main`; se omite con aviso si no existe `SNYK_TOKEN` | Sí, cuando está activo |
| `docker` | Build → prueba de humo → gate de Trivy sobre la imagen → SBOM CycloneDX | Sí |
| `sonar` | SonarCloud con Quality Gate; se omite con aviso si no existe `SONAR_TOKEN` | Sí, cuando está activo |

### CD: Jenkins (`Jenkinsfile`)

| Stage | Qué hace |
|---|---|
| Clonar repositorio | `checkout scm`; versión trazable `<commit>-b<build>` |
| Validar (lint + pruebas + cobertura) | Contenedor Node: ESLint y pruebas; publica JUnit y `lcov.info` |
| Análisis estático (SonarQube) | `sonar-scanner-cli`; el Quality Gate **bloquea** |
| Dependencias (Snyk) | `snyk test` con gate HIGH/CRITICAL (se omite si la credencial está vacía) |
| Construir imagen Docker | Runtime sin npm, usuario no root, etiquetas OCI |
| Prueba de humo del contenedor | Contenedor de solo lectura; verifica `/api/health` |
| Escaneo de seguridad (Trivy) | Reporte y SBOM archivados; gate HIGH/CRITICAL |
| Publicar imagen en el registro | `docker push` + digest inmutable |
| Desplegar (Kubernetes) | Overlay con la imagen exacta, `rollout status`, verificación de `/api/health` y de la versión en `/metrics`; `rollout undo` si falla |

## Ejecutar en local

```bash
cd plataforma-guia-implementacion
npm ci && npm run lint && npm run test:coverage
cp .env.example .env && docker compose up --build -d   # http://localhost:8080
```

### Laboratorio completo (Jenkins + SonarQube + Kubernetes + monitoreo)

Los pasos detallados están en [`entrega-unidad-3/actividad-1-laboratorio/INFORME_TECNICO.md` §10](entrega-unidad-3/actividad-1-laboratorio/INFORME_TECNICO.md#10-cómo-reproducir-el-laboratorio). En resumen:

```bash
cd jenkins && cp .env.example .env && docker compose up -d --build && ./sonarqube-init.sh
./k8s/preparar-cluster.sh                 # con Kubernetes de Docker Desktop activo
kubectl apply -k k8s/monitoring           # después de crear los Secrets (ver el informe)
```

## Estructura del repositorio

```
.
├── .github/workflows/ci.yml       CI (GitHub Actions)
├── .github/dependabot.yml         Actualización automática de dependencias
├── Jenkinsfile                    CD (Jenkins)
├── jenkins/                       Laboratorio como código: Jenkins (JCasC), registro, SonarQube
├── k8s/base/                      Despliegue de la plataforma (kustomize)
├── k8s/monitoring/                Prometheus, kube-state-metrics y Grafana (dashboard y alertas)
├── k8s/jenkins-deployer.yaml      Cuenta de servicio de Jenkins (mínimo privilegio)
├── k8s/preparar-cluster.sh        Preparación del clúster por el administrador
├── scripts/generar-trafico.js     Tráfico de prueba para el monitoreo
├── sonar-project.properties       Configuración de SonarQube / SonarCloud
├── plataforma-guia-implementacion/  Código fuente de la aplicación
├── entrega-actividad-3/           Documentación de la Unidad 2 (Actividad 3)
└── entrega-unidad-3/              Documentación de la Unidad 3 (Actividades 1 y 2)
```

## Configuración del propietario

| Elemento | Dónde | Para qué |
|---|---|---|
| Secreto `SNYK_TOKEN` | GitHub (Actions secrets) y `jenkins/.env` | Activar Snyk en el CI y en Jenkins |
| Secreto `SONAR_TOKEN` + variables `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY` | GitHub | Activar SonarCloud en el CI |
| Canal de notificación | Grafana → Alerting → Contact points | Recibir las alertas fuera del panel |
| Credencial `registry-creds` | Jenkins | Publicar en Docker Hub o GHCR |
| Protección de `main` | GitHub → Settings → Rules | Exigir CI verde antes de fusionar |

## Créditos

Aplicación: Sebastián Castellanos Escárraga y André Leonard Duque Aricapa (Práctica en Estrategias de Mejora, Unisabana e-Learning).
Arquitectura DevOps e implementación CI/CD, seguridad y monitoreo: Luis Felipe Diaz Rosas.
