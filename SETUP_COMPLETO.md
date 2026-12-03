# 🔧 Setup Completo - ZenFisio (Backend + Frontend)

**Data:** 15 de Agosto de 2026  
**Plataforma:** WSL2 (Windows)

---

## 📋 Requisitos

- [ ] PostgreSQL 14+ instalado
- [ ] Node.js 18+ instalado
- [ ] Redis (opcional, para queue)
- [ ] Git

---

## 🚀 Passo 1: Instalar PostgreSQL (WSL2)

### No Terminal WSL2:

```bash
# Atualizar package manager
sudo apt update
sudo apt upgrade -y

# Instalar PostgreSQL
sudo apt install postgresql postgresql-contrib -y

# Iniciar serviço
sudo service postgresql start

# Verificar se está rodando
sudo service postgresql status
```

### Criar usuário e banco:

```bash
# Entrar no psql
sudo -u postgres psql

# Dentro do psql, execute:
CREATE USER clinica_user WITH PASSWORD 'clinica_password';
CREATE DATABASE clinica_db OWNER clinica_user;
ALTER USER clinica_user CREATEDB;

# Ver bases criadas
\l

# Sair
\q
```

---

## 🚀 Passo 2: Configurar Backend

### 2.1 Instalar dependências

```bash
cd /var/www/projects/clinica
npm install
```

### 2.2 Verificar .env

```bash
cat .env
```

**Deve estar assim:**
```env
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USERNAME=clinica_user
DATABASE_PASSWORD=clinica_password
DATABASE_NAME=clinica_db
JWT_SECRET=dev-secret-key-change-this-in-production-12345
JWT_EXPIRATION=86400
REDIS_HOST=localhost
REDIS_PORT=6379
NODE_ENV=development
PORT=3000
```

### 2.3 Rodar migrações (criar tabelas)

```bash
# Se o projeto tiver migrations
npm run typeorm migration:run

# Ou deixar TypeORM sincronizar automaticamente
# (verifica src/config/database.config.ts)
```

### 2.4 Iniciar Backend

```bash
npm run start:dev
```

**Esperado:**
```
[Nest] 12345  - 08/15/2026, 5:30:00 PM     LOG [NestFactory] Starting Nest application...
[Nest] 12345  - 08/15/2026, 5:30:02 PM     LOG [InstanceLoader] AppModule dependencies initialized
[Nest] 12345  - 08/15/2026, 5:30:02 PM     LOG [NestFactory] Nest application successfully started on port 3000
```

---

## 🚀 Passo 3: Configurar Frontend

### 3.1 Instalar dependências

```bash
cd /var/www/projects/clinica/web
npm install
```

### 3.2 Verificar .env.local

```bash
cat .env.local
```

**Deve estar:**
```env
VITE_API_URL=http://localhost:3000
```

### 3.3 Iniciar Frontend

```bash
npm run dev
```

**Esperado:**
```
VITE v5.x.x building for development

  ➜  Local:   http://localhost:5173/
  ➜  press h + enter to show help
```

---

## ✅ Testar Integração

### 3.1 Verificar Backend

```bash
# Em novo terminal
curl http://localhost:3000/auth/profile

# Esperado: 401 Unauthorized (pois não tem token)
```

### 3.2 Acessar Frontend

1. Abra navegador: `http://localhost:5173`
2. Clique em "Cadastre-se"
3. Preencha:
   - Nome: João
   - Sobrenome: Silva
   - Email: joao@teste.com
   - Senha: senha123
   - Confirmar: senha123

4. Clique "Cadastrar"
5. **Esperado:** Redireciona para `/dashboard`

---

## 🔐 Testar Funcionalidades

### Após fazer login, você pode:

1. **Dashboard** - Ver menu de opções
2. **Agenda** - Filtrar por data (sem dados ainda)
3. **Pacientes** - Listar (vazio)
4. **Profissionais** - Listar (vazio)
5. **Prontuários** - Listar (vazio)
6. **Relatórios** - Download (sem dados)

---

## 🐛 Troubleshooting

### Erro: "Connection refused" ao conectar no banco

```bash
# Verificar se PostgreSQL está rodando
sudo service postgresql status

# Se não estiver, iniciar
sudo service postgresql start

# Verificar conexão
psql -U clinica_user -d clinica_db -h localhost -c "SELECT 1;"
```

### Erro: "Cannot find module 'xxx'" no backend

```bash
# Limpar node_modules e reinstalar
rm -rf node_modules package-lock.json
npm install
```

### Erro: "Module build failed" no frontend

```bash
cd web
rm -rf node_modules package-lock.json dist
npm install
npm run build
```

### Erro: "Port 3000 already in use"

```bash
# Matar processo na porta 3000
lsof -ti :3000 | xargs kill -9

# Ou usar porta diferente
PORT=3001 npm run start:dev
```

### Erro: "Port 5173 already in use"

```bash
# Matar processo na porta 5173
lsof -ti :5173 | xargs kill -9

# Ou deixar Vite escolher outra porta
npm run dev -- --port 5174
```

---

## 📊 Verificar Dados no Banco

```bash
# Conectar ao banco
psql -U clinica_user -d clinica_db

# Ver tabelas criadas
\dt

# Ver usuários criados
SELECT * FROM "user";

# Sair
\q
```

---

## 🚀 Modo Produção (Opcional)

### Backend

```bash
npm run build
npm run start
```

### Frontend

```bash
cd web
npm run build
# Arquivo gerado: web/dist/

# Servir localmente para testar
npm run preview
```

---

## 📚 Próximos Passos

Depois que tudo estiver rodando:

1. ✅ Teste criar usuário
2. ✅ Faça login
3. ✅ Explore o dashboard
4. ✅ Leia a documentação de APIs em `TESTE_RAPIDO.md`
5. ✅ Comece a desenvolver features

---

## 🔗 Referências Rápidas

| Item | URL/Comando |
|------|-------------|
| Frontend | `http://localhost:5173` |
| Backend API | `http://localhost:3000` |
| Docs Backend | `./IMPLEMENTACAO_COMPLETA.md` |
| Docs Frontend | `./web/README.md` |
| Exemplos API | `./TESTE_RAPIDO.md` |

---

## 💬 Dúvidas?

Se der erro, verifique:

1. ✅ PostgreSQL rodando: `sudo service postgresql status`
2. ✅ Backend compilando: `npm run build`
3. ✅ Frontend compilando: `npm run build` (no `/web`)
4. ✅ .env correto: `cat .env` e `cat web/.env.local`
5. ✅ Portas disponíveis: `lsof -i :3000` e `lsof -i :5173`

**Tudo funcionando?** 🎉 Bora codificar!

