// =============================================================================
// Jenkinsfile — Pipeline de CD (entrega continua) de la plataforma
// «Guía de estandarización y seguimiento de facilitadores»
// Diplomado en Fundamentos DevOps · Unidad 2 (Actividad 3) y Unidad 3 (Actividad 1)
//
// Stages exigidos por la guía U2:  Clonar repositorio → Construir imagen Docker →
//                                  Publicar la imagen en un registro (Docker Hub o similar)
// Stages añadidos en la U2 (entrega-actividad-3/PIPELINE_DEVOPS.md):
//   Validar (lint + pruebas) · Prueba de humo · Escaneo de seguridad (Trivy) ·
//   Desplegar (Kubernetes) con rollback condicionado.
// Stages añadidos en la U3 (entrega-unidad-3/actividad-1-laboratorio/):
//   SonarQube (SAST + Quality Gate) · Snyk (dependencias) · despliegue real en
//   Kubernetes con verificación de /metrics para Prometheus.
//
// Entorno agnóstico: el agente solo necesita Docker (y kubectl si se despliega).
// Node.js, ESLint, SonarScanner, Snyk y Trivy se ejecutan en contenedores con
// versión fijada; el workspace se comparte con ellos (WS_MOUNT).
// Basado en skills/09-cd-deployment/templates/Jenkinsfile, que corrige los
// defectos del Jenkinsfile de referencia (rollback incondicional, imagen sin
// trazabilidad al commit, apply que pisa la imagen, gate parcial).
//
// Credenciales de Jenkins (se crean en Jenkins, nunca en el repositorio;
// en el laboratorio las registra JCasC desde jenkins/.env y jenkins/secrets/):
//   registry-creds  Usuario/contraseña (token) del registro. No se necesita
//                   para el registro local de laboratorio (localhost:5000).
//   sonar-token     Secret text: token de análisis de SonarQube (vacío = se omite).
//   snyk-token      Secret text: token de la API de Snyk (vacío = se omite).
//   kubeconfig      Secret file con el kubeconfig de la cuenta de servicio
//                   jenkins-deployer, limitada al namespace (k8s/jenkins-deployer.yaml).
// Variables globales de Jenkins: SONAR_HOST_URL y SONAR_DOCKER_NETWORK.
// =============================================================================
pipeline {
  agent any

  parameters {
    string(name: 'REGISTRY', defaultValue: 'localhost:5000',
           description: 'Registro de imágenes: localhost:5000 (registro local de laboratorio), docker.io/<usuario> (Docker Hub) o ghcr.io/<owner>')
    string(name: 'REGISTRY_CREDENTIALS_ID', defaultValue: '',
           description: 'ID de la credencial usuario/token del registro (p. ej. registry-creds). Vacío = registro sin autenticación')
    booleanParam(name: 'PUSH_LATEST', defaultValue: false,
           description: 'Publicar también la etiqueta «latest» (nunca se usa para desplegar)')
    choice(name: 'DEPLOY_TARGET', choices: ['kubernetes', 'none'],
           description: 'Destino de despliegue. «none» = solo entrega (publicar la imagen, sin clúster)')
  }

  options {
    timestamps()
    timeout(time: 30, unit: 'MINUTES')
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  environment {
    APP_DIR      = 'plataforma-guia-implementacion'
    IMAGE_NAME   = 'plataforma-guia'
    NODE_IMAGE   = 'node:24-alpine'
    TRIVY_IMAGE  = 'aquasec/trivy:0.76.2'
    SONAR_SCANNER_IMAGE = 'sonarsource/sonar-scanner-cli:12.4.0.4321_8.4.0'
    SNYK_VERSION = '1.1308.4'
    K8S_NAMESPACE = 'seguimiento'
    // DEPLOY_STARTED NO se declara aquí: las variables de environment{} no se pueden
    // reasignar desde script{}. Se asigna en el stage «Desplegar» y se lee en post.
  }

  stages {
    stage('Clonar repositorio') {
      steps {
        checkout scm
        script {
          env.GIT_SHORT = sh(script: 'git rev-parse --short=12 HEAD', returnStdout: true).trim()
          env.GIT_FULL  = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
          env.VERSION   = "${env.GIT_SHORT}-b${env.BUILD_NUMBER}"   // trazable al commit y al build
          // Los parámetros se copian a variables propias: en el primer build después de
          // cambiar la definición de parámetros, Jenkins no los exporta al entorno del
          // shell (incidente del build #6: ${REGISTRY} vacío → imagen «/plataforma-guia»).
          env.IMAGE_REPO    = "${params.REGISTRY}/${env.IMAGE_NAME}"
          env.REGISTRY_HOST = params.REGISTRY.tokenize('/')[0]
          env.PUSH_LATEST_FLAG = params.PUSH_LATEST ? 'true' : 'false'
          env.IMAGE_REF = "${env.IMAGE_REPO}:${env.VERSION}"
          // Cómo ven el workspace los contenedores de herramientas: si Jenkins corre en
          // un contenedor (laboratorio), se comparten sus volúmenes; si no, se monta la ruta.
          env.WS_MOUNT = sh(script: '[ -f /.dockerenv ] && echo "--volumes-from $(hostname)" || echo "-v $WORKSPACE:$WORKSPACE"',
                            returnStdout: true).trim()
        }
        sh 'git log -1 --format="Commit %H · %an · %s"'
        echo "Imagen a construir: ${env.IMAGE_REF}"
      }
    }

    stage('Validar (lint + pruebas + cobertura)') {
      steps {
        // npm ci + sintaxis + ESLint + pruebas con umbral de cobertura (70 %), en un
        // contenedor Node fijado. Deja coverage/lcov.info (para SonarQube) y el
        // reporte JUnit (Jenkins muestra la tendencia de pruebas).
        sh '''
          docker run --rm $WS_MOUNT -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/.npm \
            -w "$WORKSPACE/$APP_DIR" "$NODE_IMAGE" \
            sh -c 'npm ci --no-audit --no-fund && npm run check:syntax && npm run lint && npm run test:ci'
        '''
      }
      post {
        always {
          junit allowEmptyResults: true, testResults: "${APP_DIR}/reports/junit.xml"
          archiveArtifacts artifacts: "${APP_DIR}/coverage/lcov.info", allowEmptyArchive: true
        }
      }
    }

    stage('Análisis estático (SonarQube)') {
      when { expression { env.SONAR_HOST_URL?.trim() } }
      steps {
        withCredentials([string(credentialsId: 'sonar-token', variable: 'SONAR_TOKEN')]) {
          sh '''
            if [ -z "$SONAR_TOKEN" ]; then echo "Credencial sonar-token vacía: análisis omitido"; exit 0; fi
            # lcov de Node usa rutas relativas a la app; SonarQube las resuelve desde la raíz
            sed -i "s#^SF:#SF:$APP_DIR/#" "$APP_DIR/coverage/lcov.info"
            # Quality Gate bloqueante: el scanner espera el veredicto y falla si es ERROR
            docker run --rm $WS_MOUNT --network "$SONAR_DOCKER_NETWORK" -u "$(id -u):$(id -g)" \
              -w "$WORKSPACE" -e SONAR_HOST_URL -e SONAR_TOKEN -e SONAR_USER_HOME=/tmp/.sonar \
              "$SONAR_SCANNER_IMAGE" \
              -Dsonar.projectKey=plataforma-guia \
              -Dsonar.projectVersion="$VERSION" \
              -Dsonar.scm.revision="$GIT_FULL" \
              -Dsonar.working.directory="$WORKSPACE/.scannerwork" \
              -Dsonar.qualitygate.wait=true -Dsonar.qualitygate.timeout=300
          '''
        }
      }
    }

    stage('Dependencias (Snyk)') {
      steps {
        withCredentials([string(credentialsId: 'snyk-token', variable: 'SNYK_TOKEN')]) {
          sh '''
            if [ -z "$SNYK_TOKEN" ]; then echo "Credencial snyk-token vacía: análisis Snyk omitido"; exit 0; fi
            # Gate: falla si hay vulnerabilidades HIGH o CRITICAL en las dependencias.
            # (código 1 = vulnerabilidades encontradas; 2 = error de ejecución)
            docker run --rm $WS_MOUNT -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/.npm \
              -e SNYK_TOKEN -e SNYK_DISABLE_ANALYTICS=1 -w "$WORKSPACE/$APP_DIR" "$NODE_IMAGE" \
              sh -c "npx --yes snyk@$SNYK_VERSION test --dev --severity-threshold=high --json-file-output=snyk-dependencias.json"
          '''
        }
      }
      post {
        always { archiveArtifacts artifacts: "${APP_DIR}/snyk-dependencias.json", allowEmptyArchive: true }
      }
    }

    stage('Construir imagen Docker') {
      steps {
        sh '''
          docker build --target runtime \
            --build-arg APP_VERSION="$VERSION" \
            --build-arg VCS_REF="$GIT_FULL" \
            -t "$IMAGE_REF" "$APP_DIR"
          docker image inspect "$IMAGE_REF" \
            --format 'Imagen {{index .RepoTags 0}} · {{.Size}} bytes · usuario {{.Config.User}} · revisión {{index .Config.Labels "org.opencontainers.image.revision"}}'
        '''
      }
    }

    stage('Prueba de humo del contenedor') {
      steps {
        sh '''
          SMOKE="smoke-$BUILD_TAG"
          # Clave efímera: se desactiva el trazado (set -x de Jenkins) para que no aparezca en el log
          set +x
          SMOKE_KEY="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \\n')"
          export DATA_KEY="$SMOKE_KEY" ADMIN_PASS="$SMOKE_KEY"
          echo "+ docker run -d --name $SMOKE (DATA_KEY y ADMIN_PASS efímeras, ocultas) $IMAGE_REF"
          docker run -d --name "$SMOKE" --read-only --tmpfs /tmp --cap-drop ALL \
            --security-opt no-new-privileges:true \
            -e DATA_KEY -e ADMIN_USER=smoke -e ADMIN_PASS "$IMAGE_REF"
          unset SMOKE_KEY DATA_KEY ADMIN_PASS
          set -x
          for _ in $(seq 1 30); do
            if docker exec "$SMOKE" wget -qO- http://127.0.0.1:8080/api/health 2>/dev/null; then echo; break; fi
            sleep 1
          done
          docker exec "$SMOKE" wget -qO- http://127.0.0.1:8080/api/health | grep -q '"ok":true'
          test "$(docker exec "$SMOKE" id -u)" != "0"
          echo "Prueba de humo OK: /api/health responde y el proceso no corre como root"
        '''
      }
      post {
        always { sh 'docker rm -f "smoke-$BUILD_TAG" >/dev/null 2>&1 || true' }
      }
    }

    stage('Escaneo de seguridad (Trivy)') {
      steps {
        sh '''
          TRIVY="docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v trivy-cache:/root/.cache $TRIVY_IMAGE"
          $TRIVY image --quiet --severity HIGH,CRITICAL --format table "$IMAGE_REF" > trivy-imagen.txt
          $TRIVY image --quiet --format cyclonedx "$IMAGE_REF" > sbom-plataforma-guia.json
          cat trivy-imagen.txt
          # Quality gate: bloquea la publicación si hay HIGH/CRITICAL con corrección disponible
          $TRIVY image --quiet --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 "$IMAGE_REF"
        '''
      }
      post {
        always { archiveArtifacts artifacts: 'trivy-imagen.txt,sbom-plataforma-guia.json', allowEmptyArchive: true }
      }
    }

    stage('Publicar imagen en el registro') {
      steps {
        script {
          if (params.REGISTRY_CREDENTIALS_ID?.trim()) {
            withCredentials([usernamePassword(credentialsId: params.REGISTRY_CREDENTIALS_ID,
                                              usernameVariable: 'REG_USER', passwordVariable: 'REG_PASS')]) {
              sh 'echo "$REG_PASS" | docker login "$REGISTRY_HOST" -u "$REG_USER" --password-stdin'
            }
          } else {
            echo "Registro sin autenticación: ${params.REGISTRY}"
          }
        }
        sh '''
          docker push "$IMAGE_REF"
          if [ "$PUSH_LATEST_FLAG" = "true" ]; then
            docker tag "$IMAGE_REF" "$IMAGE_REPO:latest"
            docker push "$IMAGE_REPO:latest"
          fi
          DIGEST=$(docker image inspect "$IMAGE_REF" --format '{{index .RepoDigests 0}}')
          echo "Publicada: $IMAGE_REF"
          echo "Digest inmutable: $DIGEST"
          printf 'imagen=%s\\ndigest=%s\\ncommit=%s\\nbuild=%s\\n' "$IMAGE_REF" "$DIGEST" "$GIT_FULL" "$BUILD_NUMBER" > imagen-publicada.txt
        '''
        archiveArtifacts artifacts: 'imagen-publicada.txt'
      }
    }

    stage('Desplegar (Kubernetes)') {
      when { expression { params.DEPLOY_TARGET == 'kubernetes' } }
      steps {
        withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
          script { env.DEPLOY_STARTED = 'true' }
          sh '''
            # Overlay con la imagen EXACTA publicada (no se aplica la base con un tag genérico)
            mkdir -p .deploy
            cat > .deploy/kustomization.yaml <<EOF
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources: [../k8s/base]
images:
  - {name: plataforma-guia, newName: ${IMAGE_REPO}, newTag: ${VERSION}}
EOF
            kubectl apply -k .deploy
            kubectl -n "$K8S_NAMESPACE" annotate deploy/plataforma-guia kubernetes.io/change-cause="$VERSION" --overwrite
            kubectl -n "$K8S_NAMESPACE" rollout status deploy/plataforma-guia --timeout=180s
            # Verificación por el proxy del Service (permiso de solo lectura services/proxy;
            # la cuenta de Jenkins no puede ejecutar comandos dentro del pod)
            SVC="/api/v1/namespaces/$K8S_NAMESPACE/services/plataforma-guia:http/proxy"
            kubectl get --raw "$SVC/api/health"
            echo
            # Monitoreo: la versión recién desplegada publica sus métricas para Prometheus
            kubectl get --raw "$SVC/metrics" | grep "^plataforma_build_info{version=\\"$VERSION\\"} 1"
            kubectl -n "$K8S_NAMESPACE" rollout history deploy/plataforma-guia | tail -5
          '''
        }
      }
    }
  }

  post {
    success {
      echo "CD completado: ${env.IMAGE_REF} validada, analizada, construida, escaneada, publicada${params.DEPLOY_TARGET == 'kubernetes' ? ' y desplegada en Kubernetes' : ''}."
    }
    failure {
      script {
        if (env.DEPLOY_STARTED == 'true') {
          withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
            sh 'kubectl -n "$K8S_NAMESPACE" rollout undo deploy/plataforma-guia || true'
          }
        } else {
          echo 'Fallo previo al despliegue: no se hace rollback (la versión en ejecución sigue intacta).'
        }
      }
    }
    always {
      sh '''
        [ -n "$REGISTRY_HOST" ] && docker logout "$REGISTRY_HOST" >/dev/null 2>&1 || true
      '''
    }
  }
}
