#Requires -Version 5.1
# controlador_agendas no Windows com um comando: infraestrutura no Docker Desktop
# (backend WSL2), migrations, seed, API e web. Na pasta do projeto:
#   .\dev.ps1                 sobe tudo (o mesmo que -Acao Up; Ctrl+C encerra web e API)
#   .\dev.ps1 -Acao Down      para a infraestrutura do Docker (o banco é mantido)
#   .\dev.ps1 -Acao Reset     apaga o banco e sobe tudo do zero (pede confirmação; -Sim pula)
#   .\dev.ps1 -Acao Logs      acompanha os logs (-Servico api = .dev\api.log; ou postgres, redis, mailpit)
#   .\dev.ps1 -Acao Status    mostra os containers e se a API e a web respondem
#   .\dev.ps1 Validate        confere o sistema num navegador de verdade (prints e relatório em validacao\)
#   .\dev.ps1 Validate Video  idem, gravando um vídeo por fluxo para assistir depois
#   .\dev.ps1 Help            mostra esta ajuda (não precisa do Docker)
# Roda no Windows PowerShell 5.1 (o que vem no Windows 10/11) e no PowerShell 7.x.
# Se o PowerShell bloquear scripts: powershell -ExecutionPolicy Bypass -File .\dev.ps1
param(
  [Parameter(Position = 0)]
  [ValidateSet('Up', 'Down', 'Reset', 'Logs', 'Status', 'Validate', 'Help')]
  [string]$Acao = 'Up',
  # Validate: vazio ou Video.
  [Parameter(Position = 1)]
  [ValidateSet('Video')]
  [string]$SubAcao,
  [string]$Servico,
  [switch]$Sim
)

# Este arquivo tem BOM (o 5.1 le script UTF-8 sem BOM como ANSI e quebra acentos e aspas);
# tests/dev.Tests.ps1 e o job dev-ps1-windows do CI conferem.
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot
$ScriptFile = $PSCommandPath

function Fail([string]$Message) { Write-Host "`n[x] $Message" -ForegroundColor Red; exit 1 }
function Step([string]$Message) { Write-Host "`n> $Message" -ForegroundColor Cyan }
function Invoke-Checked([scriptblock]$Command, [string]$What) {
  & $Command
  if ($LASTEXITCODE -ne 0) { Fail "$What falhou (código $LASTEXITCODE)." }
}

# No Windows PowerShell 5.1, o stderr de um comando nativo redirecionado vira
# erro (NativeCommandError) e, com ErrorActionPreference = Stop, derruba o
# script antes da mensagem amigável. As sondagens rodam com Continue e decidem
# só pelo código de saída (comando inexistente também conta como falha).
function Invoke-Sondagem([scriptblock]$Bloco) {
  $ErrorActionPreference = 'Continue'
  $global:LASTEXITCODE = -1
  try {
    $saida = & $Bloco 2>$null
  } catch {
    return @{ Ok = $false; Saida = $null }
  }
  return @{ Ok = ($LASTEXITCODE -eq 0); Saida = $saida }
}

# A ajuda e o comentario do topo deste arquivo (uma fonte so).
function Show-Help {
  foreach ($line in [System.IO.File]::ReadAllLines($ScriptFile)) {
    if ($line -match '^#Requires') { continue }
    if ($line -notmatch '^#') { break }
    Write-Host ($line -replace '^# ?', '')
  }
}

if ($Acao -eq 'Help') {
  Show-Help
  exit 0
}

Step 'Conferindo pré-requisitos'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Fail 'Docker Desktop não encontrado (comando docker fora do PATH). Instale o Docker Desktop (https://www.docker.com/products/docker-desktop/) com o backend WSL2.'
}
if (-not (Invoke-Sondagem { docker info }).Ok) { Fail 'O Docker Desktop não está rodando. Abra-o, espere ficar "running" e tente de novo.' }
if (-not (Invoke-Sondagem { docker compose version }).Ok) { Fail 'Docker Compose v2 não encontrado ("docker compose").' }
if ($Acao -in 'Up', 'Reset', 'Validate') {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Fail 'Node.js não encontrado. Instale o Node 24 (https://nodejs.org ou winget install OpenJS.NodeJS.LTS).'
  }
  # O NestJS 12 é só ESM: o require() dele existe a partir do Node 22.12.
  # Sem aspas duplas no argumento: o Windows PowerShell 5.1 as remove.
  $nodeVersion = [version](node -p 'process.versions.node')
  if ($nodeVersion -lt [version]'22.12') { Fail "Node $nodeVersion é antigo; o projeto precisa do Node 22.12 ou mais novo (winget install OpenJS.NodeJS.LTS)." }
}
Step 'Arquivos de ambiente'
if (-not (Test-Path .env)) { Copy-Item .env.example .env; Write-Host '  .env criado a partir do .env.example' }
if (-not (Test-Path web\.env.local)) { Copy-Item web\.env.example web\.env.local; Write-Host '  web\.env.local criado' }

# Portas com a mesma precedência do Docker Compose e da API: variável de ambiente > .env > padrão.
function Get-EnvFileValue([string]$Name) {
  $line = Get-Content .env | Where-Object { $_ -match "^$Name=" } | Select-Object -Last 1
  if ($line) { return ($line -replace "^$Name=", '').Trim().Trim('"', "'") }
  return $null
}
function Resolve-Port([string]$Name, [string]$Default) {
  $value = [Environment]::GetEnvironmentVariable($Name)
  if (-not $value) { $value = Get-EnvFileValue $Name }
  if (-not $value) { $value = $Default }
  return $value
}
function Test-PortInUse([int]$Port) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $connect = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
    return ($connect.AsyncWaitHandle.WaitOne(500) -and $client.Connected)
  } catch { return $false } finally { $client.Close() }
}
function Assert-PortFree([string]$Port, [string]$What) {
  if (-not (Test-PortInUse ([int]$Port))) { return }
  $owner = docker ps --filter "publish=$Port" --format '{{.Names}}' | Select-Object -First 1
  $who = if ($owner) { "pelo container '$owner'" } else { 'por outro processo' }
  Fail "A porta $Port ($What) já está em uso $who. Encerre quem a ocupa ou escolha outra porta no .env."
}

$ApiPort = Resolve-Port 'PORT' '8040'
$WebPort = Resolve-Port 'WEB_PORT' '8041'
$env:MAILPIT_PORT = Resolve-Port 'MAILPIT_PORT' '8065'
$env:DATABASE_PORT = Resolve-Port 'DATABASE_PORT' '5440'
$env:REDIS_PORT = Resolve-Port 'REDIS_PORT' '6380'
$env:MAIL_PORT = Resolve-Port 'MAIL_PORT' '1040'
$ApiUrl = "http://localhost:$ApiPort"
$WebUrl = "http://localhost:$WebPort"

function Test-Url([string]$Url) {
  try { Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3 | Out-Null; return $true } catch { return $false }
}

# Encerra o processo e os filhos (npm.cmd inicia o node como filho).
function Stop-Tree($Process) {
  if ($Process -and -not $Process.HasExited) { Invoke-Sondagem { taskkill /PID $Process.Id /T /F } | Out-Null }
}

# Argumentos do node para a validação: web\e2e\validate.mjs baixa o Chromium na 1a vez,
# roda a suíte de navegador do CI contra a API e a web locais e grava validacao\<data>\.
function Get-ValidateArguments([string]$Web, [string]$Api, [bool]$ComVideo = $false) {
  $arguments = @('web/e2e/validate.mjs', '--base-url', $Web, '--api-url', $Api)
  if ($ComVideo) { $arguments += '--video' }
  return , $arguments
}

switch ($Acao) {
  'Down' {
    docker compose down
    Write-Host '  Infraestrutura parada. O banco foi mantido; .\dev.ps1 sobe de novo.'
    exit 0
  }
  'Logs' {
    if ($Servico -eq 'api') {
      if (-not (Test-Path .dev\api.log)) { Fail 'Ainda não há log da API (.dev\api.log); suba com .\dev.ps1.' }
      Get-Content .dev\api.log -Tail 100 -Wait
    } elseif ($Servico) {
      docker compose logs -f --tail=100 $Servico
    } else {
      docker compose logs -f --tail=100
    }
    exit 0
  }
  'Status' {
    docker compose ps
    $webState = if (Test-Url "$WebUrl/") { 'respondendo' } else { 'não responde' }
    Write-Host "  Web ($WebUrl): $webState"
    if (Test-Url "$ApiUrl/") {
      Write-Host "  API ($ApiUrl): respondendo" -ForegroundColor Green
      exit 0
    }
    Write-Host "  API ($ApiUrl): não responde (.\dev.ps1 para subir)" -ForegroundColor Yellow
    exit 1
  }
  'Reset' {
    if (-not $Sim) {
      $answer = Read-Host '  Isso APAGA o banco local do controlador_agendas (volume do PostgreSQL) e recria os dados de demonstração. Continuar? [s/N]'
      if ($answer -notmatch '^(s|sim)$') { Write-Host '  Nada foi apagado.'; exit 0 }
    }
    Step 'Apagando a infraestrutura e o banco'
    Invoke-Checked { docker compose down -v --remove-orphans } 'docker compose down -v'
  }
  'Validate' {
    if ((Test-Url "$ApiUrl/") -and (Test-Url "$WebUrl/")) {
      Step 'Validando o que já está no ar'
      $arguments = Get-ValidateArguments $WebUrl $ApiUrl ($SubAcao -eq 'Video')
      & node @arguments
      exit $LASTEXITCODE
    }
  }
}

Assert-PortFree $ApiPort 'API, PORT'
Assert-PortFree $WebPort 'web, WEB_PORT'
# A infraestrutura deste projeto já no ar ocupa as próprias portas; senão elas precisam estar livres.
$running = (Invoke-Sondagem { docker compose ps --status running -q postgres }).Saida
if (-not $running) {
  Assert-PortFree $env:DATABASE_PORT 'PostgreSQL, DATABASE_PORT'
  Assert-PortFree $env:REDIS_PORT 'Redis, REDIS_PORT'
  Assert-PortFree $env:MAIL_PORT 'SMTP do Mailpit, MAIL_PORT'
  Assert-PortFree $env:MAILPIT_PORT 'Mailpit, MAILPIT_PORT'
}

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
# A API e a web herdam estas variáveis, que valem mais que os arquivos .env.
$env:PORT = $ApiPort
$env:CORS_ORIGINS = $WebUrl
$env:VITE_API_URL = $ApiUrl
$api = Start-Process -FilePath 'npm.cmd' -ArgumentList 'run', 'start:dev' -PassThru -WindowStyle Hidden `
  -RedirectStandardOutput .dev\api.log -RedirectStandardError .dev\api.err.log

$web = $null
try {
  $ready = $false
  for ($i = 0; $i -lt 90; $i++) {
    try { Invoke-WebRequest -Uri "$ApiUrl/" -UseBasicParsing -TimeoutSec 2 | Out-Null; $ready = $true; break } catch { }
    if ($api.HasExited) { Get-Content .dev\api.log, .dev\api.err.log -Tail 30 -ErrorAction SilentlyContinue; Fail 'A API parou ao iniciar (veja .dev\api.log).' }
    Start-Sleep -Seconds 2
  }
  if (-not $ready) { Fail 'A API não respondeu em 3 minutos (veja .dev\api.log).' }

  if ($Acao -eq 'Validate') {
    Step 'Iniciando a web (log em .dev\web.log)'
    $web = Start-Process -FilePath 'npm.cmd' -ArgumentList 'run', 'dev', '--', '--port', $WebPort, '--strictPort' `
      -WorkingDirectory (Join-Path $PSScriptRoot 'web') -PassThru -WindowStyle Hidden `
      -RedirectStandardOutput .dev\web.log -RedirectStandardError .dev\web.err.log
    for ($i = 0; $i -lt 60 -and -not (Test-Url "$WebUrl/"); $i++) {
      if ($web.HasExited) { Get-Content .dev\web.log, .dev\web.err.log -Tail 30 -ErrorAction SilentlyContinue; Fail 'A web parou ao iniciar (veja .dev\web.log).' }
      Start-Sleep -Seconds 1
    }
    if (-not (Test-Url "$WebUrl/")) { Fail 'A web não respondeu em 1 minuto (veja .dev\web.log).' }

    Step 'Validando'
    $arguments = Get-ValidateArguments $WebUrl $ApiUrl ($SubAcao -eq 'Video')
    & node @arguments
    $validation = $LASTEXITCODE
    Write-Host '  API e web encerradas; o Docker continua no ar (.\dev.ps1 -Acao Down para parar).'
    exit $validation
  }

  Write-Host ''
  Write-Host '  controlador_agendas pronto' -ForegroundColor Green
  Write-Host "    Web:      $WebUrl"
  Write-Host "    API:      $ApiUrl   (docs em $ApiUrl/docs)"
  Write-Host "    E-mails:  http://localhost:$($env:MAILPIT_PORT)   (Mailpit)"
  Write-Host '    Login:    Matheus / 123           (ou dona@controlador-agendas.local / controlador-agendas-demo)'
  Write-Host ''
  Write-Host '  Ctrl+C encerra a web e a API. Infraestrutura: .\dev.ps1 -Acao Down (ou -Acao Reset para recomeçar do zero)'
  Write-Host ''

  Push-Location web
  try { npm run dev -- --port $WebPort --strictPort } finally { Pop-Location }
}
finally {
  Stop-Tree $web
  Stop-Tree $api
}
