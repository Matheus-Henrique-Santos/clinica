#!/bin/bash

# ZenFisio Setup Script
# Configuração automática de Backend + Frontend

set -e

echo "🚀 ZenFisio - Setup Automático"
echo "================================"
echo ""

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Função para imprimir com cor
print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_info() {
    echo -e "${YELLOW}ℹ $1${NC}"
}

# 1. Verificar Node.js
echo "1️⃣ Verificando Node.js..."
if ! command -v node &> /dev/null; then
    print_error "Node.js não instalado"
    echo "   Instale: https://nodejs.org/ (v18+)"
    exit 1
fi
NODE_VERSION=$(node -v)
print_success "Node.js $NODE_VERSION"

# 2. Verificar PostgreSQL
echo ""
echo "2️⃣ Verificando PostgreSQL..."
if ! command -v psql &> /dev/null; then
    print_error "PostgreSQL não instalado"
    echo "   Instale com: sudo apt install postgresql postgresql-contrib"
    exit 1
fi
POSTGRES_VERSION=$(psql --version)
print_success "$POSTGRES_VERSION"

# 3. Iniciar PostgreSQL
echo ""
echo "3️⃣ Iniciando PostgreSQL..."
if sudo service postgresql status &> /dev/null; then
    print_success "PostgreSQL já está rodando"
else
    print_info "Iniciando PostgreSQL..."
    sudo service postgresql start || print_error "Erro ao iniciar PostgreSQL"
fi

# 4. Criar banco de dados
echo ""
echo "4️⃣ Configurando banco de dados..."
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname = 'clinica_db'" | grep -q 1 || \
sudo -u postgres psql -c "
    CREATE USER clinica_user WITH PASSWORD 'clinica_password';
    CREATE DATABASE clinica_db OWNER clinica_user;
    ALTER USER clinica_user CREATEDB;
" && print_success "Banco de dados criado"

# 5. Backend - npm install
echo ""
echo "5️⃣ Instalando dependências Backend..."
npm install --silent && print_success "Backend dependencies instaladas"

# 6. Frontend - npm install
echo ""
echo "6️⃣ Instalando dependências Frontend..."
cd web
npm install --silent && print_success "Frontend dependencies instaladas"
cd ..

# 7. Verificar build
echo ""
echo "7️⃣ Verificando compilação..."
npm run build > /dev/null 2>&1 && print_success "Backend compila sem erros"
cd web
npm run build > /dev/null 2>&1 && print_success "Frontend compila sem erros"
cd ..

# 8. Summary
echo ""
echo "================================"
echo -e "${GREEN}✓ Setup Completo!${NC}"
echo "================================"
echo ""
echo "📝 Próximas etapas:"
echo ""
echo "Terminal 1 - Backend:"
echo "  cd /var/www/projects/clinica"
echo "  npm run start:dev"
echo ""
echo "Terminal 2 - Frontend:"
echo "  cd /var/www/projects/clinica/web"
echo "  npm run dev"
echo ""
echo "Depois acesse:"
echo "  Frontend: http://localhost:5173"
echo "  Backend:  http://localhost:3000"
echo ""
echo "Credenciais de teste:"
echo "  Email: qualquer@email.com"
echo "  Senha: senha123 (mín 6 caracteres)"
echo ""
