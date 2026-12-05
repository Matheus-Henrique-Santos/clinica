# Sobe o ZenFisio no Windows com um comando: infraestrutura no Docker Desktop
# (backend WSL2), migrations, seed, API e web.
# Uso (PowerShell, na pasta do projeto):
#   powershell -ExecutionPolicy Bypass -File .\dev.ps1
# Ctrl+C encerra a web e a API; o Docker continua de pé.
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

function Fail([string]$Message) { Write-Host "`n[x] $Message" -ForegroundColor Red; exit 1 }
function Step([string]$Message) { Write-Host "`n> $Message" -ForegroundColor Cyan }
function Invoke-Checked([scriptblock]$Command, [string]$What) {
  & $Command
  if ($LASTEXITCODE -ne 0) { Fail "$What falhou (código $LASTEXITCODE)." }
}

Step 'Conferindo pré-requisitos'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Fail 'Docker não encontrado. Instale o Docker Desktop com o backend WSL2.'
}
docker info *> $null
if ($LASTEXITCODE -ne 0) { Fail 'O Docker Desktop não está rodando. Abra-o, espere ficar "running" e tente de novo.' }
docker compose version *> $null
if ($LASTEXITCODE -ne 0) { Fail 'Docker Compose v2 não encontrado ("docker compose").' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Fail 'Node.js não encontrado. Instale o Node 22+ (https://nodejs.org ou winget install OpenJS.NodeJS.LTS).'
}
$nodeMajor = [int](node -p 'process.versions.node.split(".")[0]')
if ($nodeMajor -lt 22) { Fail "Node $(node -v) é antigo; o projeto precisa do Node 22+." }
foreach ($port in 3000, 5173) {
  if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    Fail "A porta $port já está em uso. Encerre o processo que a ocupa e tente de novo."
  }
}

Step 'Arquivos de ambiente'
if (-not (Test-Path .env)) { Copy-Item .env.example .env; Write-Host '  .env criado a partir do .env.example' }
if (-not (Test-Path web\.env.local)) { Copy-Item web\.env.example web\.env.local; Write-Host '  web\.env.local criado' }

Step 'Subindo PostgreSQL, Redis e Mailpit'
Invoke-Checked { docker compose up -d --wait } 'docker compose up'

Step 'Dependências'
if (-not (Test-Path node_modules)) { Invoke-Checked { npm ci --no-audit --no-fund } 'npm ci (API)' }
if (-not (Test-Path web\node_modules)) {
  Push-Location web
  try { Invoke-Checked { npm ci --no-audit --no-fund } 'npm ci (web)' } finally { Pop-Location }
}

Step 'Migrations e dados de demonstração'
Invoke-Checked { npm run --silent migration:run } 'migration:run'
Invoke-Checked { npm run --silent db:seed } 'db:seed'

New-Item -ItemType Directory -Force -Path .dev | Out-Null
Step 'Iniciando a API (log em .dev\api.log)'
$api = Start-Process -FilePath 'npm.cmd' -ArgumentList 'run', 'start:dev' -PassThru -WindowStyle Hidden `
  -RedirectStandardOutput .dev\api.log -RedirectStandardError .dev\api.err.log

try {
  $ready = $false
  for ($i = 0; $i -lt 90; $i++) {
    try { Invoke-WebRequest -Uri 'http://localhost:3000/' -UseBasicParsing -TimeoutSec 2 | Out-Null; $ready = $true; break } catch { }
    if ($api.HasExited) { Get-Content .dev\api.log, .dev\api.err.log -Tail 30 -ErrorAction SilentlyContinue; Fail 'A API parou ao iniciar (veja .dev\api.log).' }
    Start-Sleep -Seconds 2
  }
  if (-not $ready) { Fail 'A API não respondeu em 3 minutos (veja .dev\api.log).' }

  Write-Host ''
  Write-Host '  ZenFisio pronto' -ForegroundColor Green
  Write-Host '    Web:      http://localhost:5173'
  Write-Host '    API:      http://localhost:3000   (docs em http://localhost:3000/docs)'
  Write-Host '    E-mails:  http://localhost:8025   (Mailpit)'
  Write-Host '    Login:    Matheus / 123           (ou dona@zenfisio.local / zenfisio-demo)'
  Write-Host ''
  Write-Host '  Ctrl+C encerra a web e a API. Para parar o banco: docker compose stop'
  Write-Host ''

  Push-Location web
  try { npm run dev -- --port 5173 --strictPort } finally { Pop-Location }
}
finally {
  # npm.cmd starts node as a child: end the whole tree.
  if (-not $api.HasExited) { taskkill /PID $api.Id /T /F *> $null }
}
