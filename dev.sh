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
for port in 3000 5173; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    fail "A porta $port já está em uso. Encerre o processo que a ocupa e tente de novo."
  fi
done

step "Arquivos de ambiente"
[ -f .env ] || { cp .env.example .env; echo "  .env criado a partir do .env.example"; }
[ -f web/.env.local ] || { cp web/.env.example web/.env.local; echo "  web/.env.local criado"; }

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
npm run start:dev > .dev/api.log 2>&1 &
api_pid=$!
trap 'kill $api_pid 2>/dev/null || true' EXIT INT TERM

for _ in $(seq 1 90); do
  curl -fsS http://localhost:3000/ >/dev/null 2>&1 && break
  kill -0 $api_pid 2>/dev/null || { tail -n 30 .dev/api.log; fail "A API parou ao iniciar (veja .dev/api.log)."; }
  sleep 2
done
curl -fsS http://localhost:3000/ >/dev/null 2>&1 || fail "A API não respondeu em 3 minutos (veja .dev/api.log)."

cat <<'INFO'

  ✔ ZenFisio pronto
    Web:      http://localhost:5173
    API:      http://localhost:3000   (docs em http://localhost:3000/docs)
    E-mails:  http://localhost:8025   (Mailpit)
    Login:    Matheus / 123           (ou dona@zenfisio.local / zenfisio-demo)

  Ctrl+C encerra a API e a web. Para parar o banco: docker compose stop

INFO
(cd web && npm run dev -- --port 5173 --strictPort)
