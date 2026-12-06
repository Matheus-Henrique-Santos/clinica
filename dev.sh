#!/usr/bin/env bash
# Sobe o ZenFisio no WSL/Linux com um comando: infraestrutura no Docker
# (PostgreSQL + pgvector, Redis, Mailpit), migrations, seed, API e web.
# Uso: ./dev.sh   (Ctrl+C encerra a API e a web; o Docker continua de pé)
set -euo pipefail
cd "$(dirname "$0")"

fail() { printf '\n\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }
step() { printf '\n\033[36m▸ %s\033[0m\n' "$1"; }

step "Conferindo pré-requisitos"
command -v docker >/dev/null || fail "Docker não encontrado. No WSL, instale o Docker Desktop no Windows e ative a integração com esta distro (Settings → Resources → WSL integration)."
docker info >/dev/null 2>&1 || fail "O Docker não está rodando. Abra o Docker Desktop (ou 'sudo service docker start') e tente de novo."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 não encontrado ('docker compose')."
command -v node >/dev/null || fail "Node.js não encontrado. Instale o Node 22+ (ex.: nvm install 22)."
node_major=$(node -p 'process.versions.node.split(".")[0]')
[ "$node_major" -ge 22 ] || fail "Node $(node -v) é antigo; o projeto precisa do Node 22+."
step "Arquivos de ambiente"
[ -f .env ] || { cp .env.example .env; echo "  .env criado a partir do .env.example"; }
[ -f web/.env.local ] || { cp web/.env.example web/.env.local; echo "  web/.env.local criado"; }

# Portas com a mesma precedência do Docker Compose e da API: variável do shell > .env > padrão.
env_file_value() {
  grep -E "^$1=" .env 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d "\"'\r" || true
}
port_var() { # nome, padrão
  local value="${!1:-}"
  [ -n "$value" ] || value=$(env_file_value "$1")
  printf '%s' "${value:-$2}"
}
API_PORT=$(port_var PORT 8040)
WEB_PORT=$(port_var WEB_PORT 8041)
MAILPIT_PORT=$(port_var MAILPIT_PORT 8065)
DATABASE_PORT=$(port_var DATABASE_PORT 5440)
REDIS_PORT=$(port_var REDIS_PORT 6380)
MAIL_PORT=$(port_var MAIL_PORT 1040)
export DATABASE_PORT REDIS_PORT MAIL_PORT MAILPIT_PORT
API_URL="http://localhost:$API_PORT"
WEB_URL="http://localhost:$WEB_PORT"

port_in_use() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
check_free() { # porta, o que é
  port_in_use "$1" || return 0
  local owner who="por outro processo"
  owner=$(docker ps --filter "publish=$1" --format '{{.Names}}' | head -n 1)
  [ -z "$owner" ] || who="pelo container '$owner'"
  fail "A porta $1 ($2) já está em uso $who. Encerre quem a ocupa ou escolha outra porta no .env."
}
check_free "$API_PORT" "API, PORT"
check_free "$WEB_PORT" "web, WEB_PORT"
# A infraestrutura deste projeto já no ar ocupa as próprias portas; senão elas precisam estar livres.
if [ -z "$(docker compose ps --status running -q postgres 2>/dev/null)" ]; then
  check_free "$DATABASE_PORT" "PostgreSQL, DATABASE_PORT"
  check_free "$REDIS_PORT" "Redis, REDIS_PORT"
  check_free "$MAIL_PORT" "SMTP do Mailpit, MAIL_PORT"
  check_free "$MAILPIT_PORT" "Mailpit, MAILPIT_PORT"
fi

step "Subindo PostgreSQL, Redis e Mailpit"
docker compose up -d --wait

step "Dependências"
[ -d node_modules ] || npm ci --no-audit --no-fund
[ -d web/node_modules ] || (cd web && npm ci --no-audit --no-fund)

step "Migrations e dados de demonstração"
npm run --silent migration:run
npm run --silent db:seed

mkdir -p .dev
step "Iniciando a API (log em .dev/api.log)"
PORT="$API_PORT" CORS_ORIGINS="$WEB_URL" npm run start:dev > .dev/api.log 2>&1 &
api_pid=$!
trap 'kill $api_pid 2>/dev/null || true' EXIT INT TERM

for _ in $(seq 1 90); do
  curl -fsS "$API_URL/" >/dev/null 2>&1 && break
  kill -0 $api_pid 2>/dev/null || { tail -n 30 .dev/api.log; fail "A API parou ao iniciar (veja .dev/api.log)."; }
  sleep 2
done
curl -fsS "$API_URL/" >/dev/null 2>&1 || fail "A API não respondeu em 3 minutos (veja .dev/api.log)."

cat <<INFO

  ✔ ZenFisio pronto
    Web:      $WEB_URL
    API:      $API_URL   (docs em $API_URL/docs)
    E-mails:  http://localhost:$MAILPIT_PORT   (Mailpit)
    Login:    Matheus / 123           (ou dona@zenfisio.local / zenfisio-demo)

  Ctrl+C encerra a API e a web. Para parar o banco: docker compose stop

INFO
(cd web && VITE_API_URL="$API_URL" npm run dev -- --port "$WEB_PORT" --strictPort)
