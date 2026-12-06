#!/usr/bin/env bash
# =============================================================================
# Configuración inicial de SonarQube (una sola vez, idempotente):
#   1. Espera a que SonarQube esté UP.
#   2. Reemplaza la contraseña por defecto de «admin» por una aleatoria.
#   3. Crea el proyecto «plataforma-guia» y un token de análisis limitado a él.
#   4. Guarda contraseña y token en jenkins/.env (no versionado). No imprime secretos.
# Después: docker compose up -d jenkins   (JCasC registra la credencial sonar-token)
# Basado en scripts/02-sonarqube.sh de la referencia (skill 05), sin dejar el
# token en un archivo suelto ni en la salida.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")"
URL="${SONAR_URL:-http://localhost:9000}"
ENV_FILE=.env
PROJECT=plataforma-guia
[ -f "$ENV_FILE" ] || { echo "Falta $ENV_FILE (copiar desde .env.example)"; exit 1; }

get_var() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- || true; }
set_var() { # reemplaza o agrega KEY=VALUE sin mostrar el valor
  if grep -qE "^$1=" "$ENV_FILE"; then
    tmp=$(mktemp); grep -vE "^$1=" "$ENV_FILE" > "$tmp"; printf '%s=%s\n' "$1" "$2" >> "$tmp"; cat "$tmp" > "$ENV_FILE"; rm -f "$tmp"
  else printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"; fi
}

echo "Esperando a SonarQube en $URL ..."
for _ in $(seq 1 90); do
  curl -fs "$URL/api/system/status" | grep -q '"status":"UP"' && break
  sleep 5
done
curl -fs "$URL/api/system/status" | grep -q '"status":"UP"' || { echo "SonarQube no respondió"; exit 1; }

PASS="$(get_var SONAR_ADMIN_PASSWORD)"
if [ -z "$PASS" ]; then
  # Política de SonarQube: mayúscula, minúscula, dígito y carácter especial (≥ 12)
  PASS="$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)Aa9-"
  # Solo funciona mientras la contraseña sea la de fábrica (admin/admin)
  code=$(curl -s -o /dev/null -w '%{http_code}' -u admin:admin -X POST "$URL/api/users/change_password" \
    --data-urlencode login=admin --data-urlencode previousPassword=admin --data-urlencode "password=$PASS")
  [ "$code" = 204 ] || { echo "No se pudo cambiar la contraseña de admin (HTTP $code)"; exit 1; }
  set_var SONAR_ADMIN_PASSWORD "$PASS"
  echo "Contraseña de admin cambiada y guardada en $ENV_FILE"
else
  echo "La contraseña de admin ya estaba definida en $ENV_FILE"
fi

if ! curl -fs -u "admin:$PASS" "$URL/api/projects/search?projects=$PROJECT" | grep -q "\"key\":\"$PROJECT\""; then
  curl -fs -u "admin:$PASS" -X POST "$URL/api/projects/create" \
    --data-urlencode "project=$PROJECT" --data-urlencode "name=Plataforma Guia - seguimiento de facilitadores" >/dev/null
  echo "Proyecto $PROJECT creado"
fi

if [ -z "$(get_var SONAR_TOKEN)" ]; then
  name="jenkins-$(date +%Y%m%d%H%M%S)"
  token=$(curl -fs -u "admin:$PASS" -X POST "$URL/api/user_tokens/generate" \
    --data-urlencode "name=$name" --data-urlencode type=PROJECT_ANALYSIS_TOKEN \
    --data-urlencode "projectKey=$PROJECT" | sed -E 's/.*"token":"([^"]+)".*/\1/')
  [ -n "$token" ] || { echo "No se pudo generar el token"; exit 1; }
  set_var SONAR_TOKEN "$token"
  echo "Token de análisis «$name» (solo para $PROJECT) guardado en $ENV_FILE"
else
  echo "SONAR_TOKEN ya estaba definido en $ENV_FILE"
fi
echo "Listo. Aplicar con: docker compose up -d jenkins"
