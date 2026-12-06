#!/usr/bin/env bash
# =============================================================================
# Preparación del clúster por el ADMINISTRADOR (una vez, idempotente):
#   1. Crea la infraestructura de la plataforma que Jenkins NO puede modificar
#      (separación de funciones): namespace, volumen, Service y NetworkPolicy.
#   2. Aplica k8s/jenkins-deployer.yaml (ServiceAccount, Role, token).
#   3. Escribe jenkins/secrets/kubeconfig solo con ese token y el CA del clúster.
# Los Secrets de la aplicación y de Grafana se crean aparte (ver
# k8s/base/deployment.yaml y k8s/monitoring/grafana.yaml).
# El servidor por defecto es el API de Kubernetes de Docker Desktop tal como se
# ve desde el contenedor de Jenkins (ver extra_hosts en jenkins/compose.yaml).
# No imprime el token. El archivo queda fuera de git (jenkins/secrets/.gitignore).
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
SERVER="${K8S_API_SERVER:-https://kubernetes.docker.internal:6443}"
OUT=jenkins/secrets/kubeconfig
NS=seguimiento

kubectl apply -f k8s/base/namespace.yaml -f k8s/base/infraestructura.yaml
kubectl apply -f k8s/jenkins-deployer.yaml
for _ in $(seq 1 20); do
  TOKEN=$(kubectl -n "$NS" get secret jenkins-deployer-token -o jsonpath='{.data.token}' 2>/dev/null | base64 -d || true)
  [ -n "$TOKEN" ] && break
  sleep 1
done
[ -n "$TOKEN" ] || { echo "El token de jenkins-deployer no se generó"; exit 1; }
CA=$(kubectl -n "$NS" get secret jenkins-deployer-token -o jsonpath='{.data.ca\.crt}')

mkdir -p "$(dirname "$OUT")"
umask 077
cat > "$OUT" <<EOF
apiVersion: v1
kind: Config
clusters:
  - name: laboratorio
    cluster:
      server: $SERVER
      certificate-authority-data: $CA
users:
  - name: jenkins-deployer
    user:
      token: $TOKEN
contexts:
  - name: jenkins-deployer@laboratorio
    context: { cluster: laboratorio, user: jenkins-deployer, namespace: $NS }
current-context: jenkins-deployer@laboratorio
EOF
unset TOKEN
echo "kubeconfig de jenkins-deployer escrito en $OUT (servidor $SERVER)"
