# 🛠️ Comandos Úteis - ZenFisio

## 🚀 Development

```bash
# Rodar servidor com auto-reload
npm run start:dev

# Build do projeto
npm run build

# Rodar versão compilada
npm start

# Format código
npm run format

# Lint
npm run lint
```

---

## 🗄️ Database & TypeORM

```bash
# Sincronizar entities com banco (development only)
npm run typeorm schema:sync

# Criar nova migration
npm run typeorm migration:create src/database/migrations/MigrationName

# Rodar migrations
npm run typeorm migration:run

# Reverter última migration
npm run typeorm migration:revert

# Gerar migration automática baseada em entities
npm run typeorm migration:generate src/database/migrations/Auto

# Ver status das migrations
npm run typeorm migration:show
```

---

## 🧪 Testing

```bash
# Rodar testes unitários
npm run test

# Watch mode (re-run on changes)
npm run test:watch

# Coverage
npm run test:cov

# E2E tests
npm run test:e2e
```

---

## 🔧 NestJS CLI - Gerar Arquivos

```bash
# Gerar novo módulo
nest generate module modules/clinics

# Gerar controller
nest generate controller modules/clinics/controllers/clinics

# Gerar service
nest generate service modules/clinics/services/clinics

# Gerar dto
nest generate class modules/clinics/dto/create-clinic.dto

# Gerar entity
nest generate class modules/clinics/entities/clinic.entity

# Tudo de uma vez (resource)
nest generate resource modules/clinics
```

---

## 🔐 Testes de API

### Registrar usuário
```bash
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "senha123",
    "firstName": "João",
    "lastName": "Silva"
  }'
```

### Login
```bash
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "senha123"
  }'
```

### Usar token (copiar do login)
```bash
export TOKEN="eyJhbGc..."

curl -X GET http://localhost:3000/auth/profile \
  -H "Authorization: Bearer $TOKEN"
```

---

## 📝 Logs e Debug

### Ver logs do Node
```bash
# Com timestamp
DEBUG=* npm run start:dev

# Apenas NestJS
DEBUG=nestjs* npm run start:dev

# Apenas seu app
DEBUG=clinica:* npm run start:dev
```

### PostgreSQL
```bash
# Conectar ao banco
psql -U clinica_user -d clinica_db

# Ver tabelas
\dt

# Ver estrutura de uma tabela
\d users

# Sair
\q
```

---

## 🧹 Limpeza

```bash
# Remover node_modules
rm -rf node_modules

# Reinstalar
npm install

# Limpar cache npm
npm cache clean --force

# Remover build
rm -rf dist

# Remover .env local (voltar ao .env.example)
rm .env
```

---

## 📦 Dependências

### Instalar nova dependência
```bash
npm install nome-do-pacote
```

### Dev dependency
```bash
npm install -D nome-do-pacote
```

### Atualizar tudo
```bash
npm update
```

### Ver dependências desatualizadas
```bash
npm outdated
```

### Audit de segurança
```bash
npm audit

# Corrigir vulnerabilidades automaticamente
npm audit fix
```

---

## 🌿 Git Útil

```bash
# Ver status
git status

# Staging files
git add .

# Commit
git commit -m "feat: message"

# Ver branches
git branch -a

# Criar branch
git checkout -b feature/nome-feature

# Switch branch
git checkout develop

# Ver histórico
git log --oneline -10

# Ver diferenças
git diff

# Stash changes (guardar temporariamente)
git stash

# Aplicar stash
git stash pop
```

---

## 🐳 Docker (Quando Usar)

```bash
# Rodar PostgreSQL em container
docker run --name clinica-postgres \
  -e POSTGRES_USER=clinica_user \
  -e POSTGRES_PASSWORD=clinica_password \
  -e POSTGRES_DB=clinica_db \
  -p 5432:5432 \
  -d postgres:15

# Rodar Redis em container
docker run --name clinica-redis \
  -p 6379:6379 \
  -d redis:7

# Ver containers
docker ps

# Parar container
docker stop clinica-postgres
```

---

## 🔍 VSCode Debugging

Adicionar ao `.vscode/launch.json`:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "launch",
      "name": "NestJS Debug",
      "skipFiles": ["<node_internals>/**"],
      "program": "${workspaceFolder}/node_modules/.bin/nest",
      "args": ["start", "--debug", "--watch"],
      "console": "integratedTerminal"
    }
  ]
}
```

Depois pressionar F5 pra iniciar debug.

---

## 📚 Links Úteis

| Recurso | URL |
|---------|-----|
| NestJS Docs | https://docs.nestjs.com |
| TypeORM | https://typeorm.io |
| PostgreSQL | https://www.postgresql.org/docs |
| JWT | https://jwt.io |
| Postman | https://www.postman.com |
| Insomnia | https://insomnia.rest |

---

## ⚡ Tips & Tricks

### Rápida checagem de tudo
```bash
npm run build && npm run test:cov
```

### Resetar banco (CUIDADO!)
```bash
# Deletar e recriar
psql -U clinica_user -d clinica_db -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"

# Depois rodar server pra sincronizar entities
npm run start:dev
```

### Ver porta ocupada
```bash
# Linux/Mac
lsof -i :3000

# Windows
netstat -ano | findstr :3000
```

### Matar processo na porta 3000
```bash
# Linux/Mac
kill -9 $(lsof -t -i:3000)

# Windows
taskkill /PID <PID> /F
```

---

## 🚨 Troubleshooting

### "Cannot find module"
```bash
rm -rf node_modules
npm install
npm run build
```

### "Port already in use"
```bash
# Mude o PORT em .env
PORT=3001 npm run start:dev
```

### "Connection refused (Database)"
```bash
# Verifique se PostgreSQL está rodando
sudo service postgresql status

# Se não, reinicie
sudo service postgresql restart
```

### "JWT token expired"
```bash
# Faça login novamente pra pegar novo token
```

---

**Updated**: 2026-08-15

