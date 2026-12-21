#!/usr/bin/env bash
# controlador_agendas no WSL/Linux com um comando: infraestrutura no Docker
# (PostgreSQL + pgvector, Redis, Mailpit), migrations, seed, API e web.
#   ./dev.sh            sobe tudo (o mesmo que ./dev.sh up; Ctrl+C encerra API e web)
#   ./dev.sh down       para a infraestrutura do Docker (o banco é mantido)
#   ./dev.sh reset      apaga o banco e sobe tudo do zero (pede confirmação; -y pula)
#   ./dev.sh logs       acompanha os logs (api = .dev/api.log; ou postgres, redis, mailpit)
#   ./dev.sh status     mostra os containers e se a API e a web respondem
#   ./dev.sh validate [video]   confere o sistema num navegador de verdade (prints e relatório em
#                       validacao/); com video, grava um vídeo por fluxo para assistir depois
set -euo pipefail
cd "$(dirname "$0")"

fail() { printf '\n\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }
step() { printf '\n\033[36m▸ %s\033[0m\n' "$1"; }

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; }

ACTION="${1:-up}"
[ $# -gt 0 ] && shift
case "$ACTION" in
  up | down | reset | logs | status | validate) ;;
  -h | --help | help) usage; exit 0 ;;
  *) usage >&2; fail "Comando desconhecido: '$ACTION'." ;;
esac
VALIDATE_OPTIONS=()
if [ "$ACTION" = validate ]; then
  case "$*" in
    "") ;;
    video) VALIDATE_OPTIONS+=(--video) ;;
    *) fail "Use: ./dev.sh validate [video]" ;;
  esac
fi

step "Conferindo pré-requisitos"
command -v docker >/dev/null || fail "Docker não encontrado. No WSL, instale o Docker Desktop no Windows e ative a integração com esta distro (Settings → Resources → WSL integration)."
docker info >/dev/null 2>&1 || fail "O Docker não está rodando. Abra o Docker Desktop (ou 'sudo service docker start') e tente de novo."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 não encontrado ('docker compose')."
if [ "$ACTION" = up ] || [ "$ACTION" = reset ] || [ "$ACTION" = validate ]; then
  command -v node >/dev/null || fail "Node.js não encontrado. Instale o Node 24 (ex.: nvm install 24)."
  # O NestJS 12 é só ESM: o require() dele existe a partir do Node 22.12.
  node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 12) ? 0 : 1)' ||
    fail "Node $(node -v) é antigo; o projeto precisa do Node 22.12 ou mais novo (ex.: nvm install 24)."
fi
case "$PWD" in
  /mnt/[a-z]/*)
    echo "  AVISO: o projeto está no disco do Windows ($PWD). No WSL, npm e Docker ficam bem mais lentos"
    echo "         assim; clone dentro do Linux (ex.: ~/projetos)."
    ;;
esac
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
api_answers() { curl -fsS "$API_URL/" >/dev/null 2>&1; }
web_answers() { curl -fsS "$WEB_URL/" >/dev/null 2>&1; }

# npm e o "nest --watch" deixam filhos: encerra a árvore inteira, das folhas para a raiz.
kill_tree() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null || true); do kill_tree "$child"; done
  kill "$1" 2>/dev/null || true
}

# Validação de 1 comando: a suíte de navegador do CI contra a API e a web locais.
# web/e2e/validate.mjs baixa o Chromium na 1ª vez e grava validacao/<data>/.
run_validation() {
  node web/e2e/validate.mjs --base-url "$WEB_URL" --api-url "$API_URL" ${VALIDATE_OPTIONS[@]+"${VALIDATE_OPTIONS[@]}"}
}

case "$ACTION" in
  down)
    docker compose down
    echo "  Infraestrutura parada. O banco foi mantido; ./dev.sh sobe de novo."
    exit 0
    ;;
  logs)
    if [ "${1:-}" = api ]; then
      [ -f .dev/api.log ] || fail "Ainda não há log da API (.dev/api.log); suba com ./dev.sh."
      exec tail -n 100 -f .dev/api.log
    fi
    exec docker compose logs -f --tail=100 "$@"
    ;;
  status)
    docker compose ps
    web_state="não responde"
    web_answers && web_state="respondendo"
    echo "  Web ($WEB_URL): $web_state"
    if api_answers; then
      echo "  API ($API_URL): respondendo"
    else
      echo "  API ($API_URL): não responde (./dev.sh para subir)"
      exit 1
    fi
    exit 0
    ;;
  reset)
    if [ "${1:-}" != "-y" ] && [ "${1:-}" != "--yes" ]; then
      printf '  Isso APAGA o banco local do controlador_agendas (volume do PostgreSQL) e recria os dados de demonstração. Continuar? [s/N] '
      read -r answer || answer=""
      case "$answer" in s | S | sim | SIM) ;; *) echo "  Nada foi apagado."; exit 0 ;; esac
    fi
    step "Apagando a infraestrutura e o banco"
    docker compose down -v --remove-orphans
    ;;
  validate)
    if api_answers && web_answers; then
      step "Validando o que já está no ar"
      status=0
      run_validation || status=$?
      exit "$status"
    fi
    ;;
esac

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
web_pid=""
trap 'kill_tree $api_pid; [ -z "$web_pid" ] || kill_tree "$web_pid"' EXIT INT TERM

for _ in $(seq 1 90); do
  api_answers && break
  kill -0 $api_pid 2>/dev/null || { tail -n 30 .dev/api.log; fail "A API parou ao iniciar (veja .dev/api.log)."; }
  sleep 2
done
api_answers || fail "A API não respondeu em 3 minutos (veja .dev/api.log)."

if [ "$ACTION" = validate ]; then
  step "Iniciando a web (log em .dev/web.log)"
  (cd web && VITE_API_URL="$API_URL" exec npm run dev -- --port "$WEB_PORT" --strictPort) > .dev/web.log 2>&1 &
  web_pid=$!
  for _ in $(seq 1 60); do
    web_answers && break
    kill -0 "$web_pid" 2>/dev/null || { tail -n 30 .dev/web.log; fail "A web parou ao iniciar (veja .dev/web.log)."; }
    sleep 1
  done
  web_answers || fail "A web não respondeu em 1 minuto (veja .dev/web.log)."

  step "Validando"
  status=0
  run_validation || status=$?
  echo "  API e web encerradas; o Docker continua no ar (./dev.sh down para parar)."
  exit "$status"
fi

cat <<INFO

  ✔ controlador_agendas pronto
    Web:      $WEB_URL
    API:      $API_URL   (docs em $API_URL/docs)
    E-mails:  http://localhost:$MAILPIT_PORT   (Mailpit)
    Login:    Matheus / 123           (ou dona@controlador-agendas.local / controlador-agendas-demo)

  Ctrl+C encerra a API e a web. Infraestrutura: ./dev.sh down (ou reset para recomeçar do zero)

INFO
(cd web && VITE_API_URL="$API_URL" npm run dev -- --port "$WEB_PORT" --strictPort)
