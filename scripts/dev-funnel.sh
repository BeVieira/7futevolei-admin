#!/usr/bin/env bash
# Sobe o ambiente de dev exposto em HTTPS pelo Tailscale Funnel — pra testar
# login com Google, PWA e push no celular (o Google e o navegador exigem
# HTTPS fora de localhost). Liga o Funnel, sobe os containers com os logs
# no terminal e, no Ctrl+C, para os containers e desliga o Funnel.
#
#   pnpm dev:funnel            # ou: ./scripts/dev-funnel.sh
#   pnpm dev:funnel --build    # argumentos extras vão pro `docker compose up`
#
# Uma vez por máquina: `sudo tailscale set --operator=$USER` (pra não pedir
# sudo) e cadastrar a URL do Funnel no Client ID do Google (ver README).
set -euo pipefail

cd "$(dirname "$0")/.."

PORT=5173

if ! tailscale status >/dev/null 2>&1; then
  echo "Tailscale não está conectado. Rode \`tailscale login\` e tente de novo." >&2
  exit 1
fi

cleaned_up=false
cleanup() {
  $cleaned_up && return
  cleaned_up=true
  echo
  echo "Parando containers..."
  docker compose stop || true
  echo "Desligando o Funnel..."
  tailscale funnel --https=443 off || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM

tailscale funnel --bg "$PORT" >/dev/null
host=$(tailscale status --json | sed -n 's/^\s*"DNSName": "\(.*\)\.",$/\1/p' | head -n 1)
echo "Funnel ligado: https://$host  (Ctrl+C para parar tudo)"
echo

docker compose up "$@"
