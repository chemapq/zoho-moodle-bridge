#!/usr/bin/env bash
# Despliegue del puente Zoho ↔ Moodle (API) en https://entorno-qa-5.awakelab.world/bridge
#
#   ./deploy.sh deploy          despliega el último commit de main
#   ./deploy.sh deploy <sha>    despliega ese commit (40 caracteres, tiene que estar en main)
#   ./deploy.sh status          commit desplegado, estado del proceso y /ready
#   ./deploy.sh logs            últimas 200 líneas del registro de la API
#
# Usa la misma clave que el evaluador (carlosv-education, allí este script es deploy2.sh): en el servidor la
# recibe un despachador que, con el prefijo «bridge», manda la orden a este proyecto. Solo puede ejecutar
# estas órdenes, no da shell.
# Ruta de la clave: variable CARLOSV_DEPLOY_KEY (por defecto ~/.ssh/carlosv_deploy).
set -euo pipefail

KEY="${CARLOSV_DEPLOY_KEY:-$HOME/.ssh/carlosv_deploy}"
HOST="ubuntu@13.38.161.213"

usage() { sed -n '4,7p' "$0" | sed 's/^# \{0,1\}//'; exit 64; }

case "${1:-}" in
  deploy)
    if [[ -n "${2:-}" && ! "$2" =~ ^[0-9a-f]{40}$ ]]; then
      echo "El sha tiene que ser el completo (40 caracteres): git rev-parse HEAD" >&2
      exit 64
    fi
    CMD="bridge deploy${2:+ $2}"
    ;;
  status|logs) CMD="bridge $1" ;;
  *) usage ;;
esac

[[ -r "$KEY" ]] || { echo "No encuentro la clave $KEY (define CARLOSV_DEPLOY_KEY)" >&2; exit 66; }

exec ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -T "$HOST" "$CMD"
