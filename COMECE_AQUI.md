# 🎯 COMECE AQUI - Setup em 5 Minutos

**ZenFisio Backend + Frontend**

---

## ✅ Pré-requisitos

Antes de começar, verifique se tem:

```bash
# Node.js (v18+)
node --version

# PostgreSQL (se não tiver, instale)
psql --version
```

---

## 🚀 Setup Rápido (Automático)

### Opção 1: Script Automático (Recomendado)

```bash
cd /var/www/projects/clinica
chmod +x setup.sh
./setup.sh
```

Este script vai:
- ✅ Verificar Node.js e PostgreSQL
- ✅ Iniciar PostgreSQL
- ✅ Criar banco de dados `clinica_db`
- ✅ Instalar dependências Backend
- ✅ Instalar dependências Frontend
- ✅ Compilar ambos

---

## 📋 Setup Manual (Se o script não funcionar)

### Passo 1: PostgreSQL

Se não tem PostgreSQL instalado:

```bash
# Ubuntu/WSL2
sudo apt update
sudo apt install postgresql postgresql-contrib -y
sudo service postgresql start

# Criar banco
sudo -u postgres psql -c "
    CREATE USER clinica_user WITH PASSWORD 'clinica_password';
    CREATE DATABASE clinica_db OWNER clinica_user;
    ALTER USER clinica_user CREATEDB;
"
```

### Passo 2: Backend

```bash
cd /var/www/projects/clinica
npm install
npm run build
```

### Passo 3: Frontend

```bash
cd /var/www/projects/clinica/web
npm install
npm run build
```

---

## 🏃 Executar (Sempre)

### Terminal 1 - Backend

```bash
cd /var/www/projects/clinica
npm run start:dev
```

Esperado:
```
[Nest] 12345 LOG [NestFactory] Nest application successfully started on port 3000
```

### Terminal 2 - Frontend

```bash
cd /var/www/projects/clinica/web
npm run dev
```

Esperado:
```
➜  Local:   http://localhost:5173/
```

---

## 🌐 Acessar

### Frontend (Interface Visual)
```
http://localhost:5173
```

### Backend API (Para testes)
```
http://localhost:3000
```

---

## 🧪 Testar

### 1. Registrar usuário

1. Abra: `http://localhost:5173/register`
2. Preencha:
   - Nome: João
   - Sobrenome: Silva
   - Email: joao@teste.com
   - Senha: senha123
3. Clique "Cadastrar"

### 2. Fazer login

1. Abra: `http://localhost:5173/login`
2. Use email/senha que acabou de criar
3. Clique "Entrar"

### 3. Explorar

- Dashboard em `/dashboard`
- Agenda em `/appointments`
- Pacientes em `/patients`
- Profissionais em `/professionals`
- Prontuários em `/evolutions`
- Relatórios em `/reports`

---

## 🔧 Variáveis de Ambiente

Já estão configuradas, mas se precisar editar:

### Backend (`.env`)
```env
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USERNAME=clinica_user
DATABASE_PASSWORD=clinica_password
DATABASE_NAME=clinica_db
JWT_SECRET=dev-secret-key-change-this-in-production-12345
PORT=3000
```

### Frontend (`web/.env.local`)
```env
VITE_API_URL=http://localhost:3000
```

---

## 🐛 Se der erro...

### "Connection refused" (Banco não conecta)
```bash
sudo service postgresql start
sudo service postgresql status
```

### "Port 3000 already in use" (Porta ocupada)
```bash
lsof -ti :3000 | xargs kill -9
```

### "Port 5173 already in use"
```bash
lsof -ti :5173 | xargs kill -9
```

### "Module not found" (NPM)
```bash
cd /var/www/projects/clinica
rm -rf node_modules package-lock.json
npm install
```

### Nada funciona?
Veja `SETUP_COMPLETO.md` para troubleshooting completo.

---

## ✅ Checklist Final

- [ ] Node.js instalado (`node --version`)
- [ ] PostgreSQL instalado e rodando
- [ ] Backend compilando (`npm run build`)
- [ ] Frontend compilando (`npm run build`)
- [ ] Backend rodando em `http://localhost:3000`
- [ ] Frontend rodando em `http://localhost:5173`
- [ ] Conseguiu fazer login

---

## 🎉 Próximo Passo

Depois que tudo estiver rodando:

1. Explore o dashboard
2. Leia `IMPLEMENTACAO_COMPLETA.md` (Backend)
3. Leia `web/README.md` (Frontend)
4. Veja `TESTE_RAPIDO.md` para exemplos de API

---

## 📞 Suporte Rápido

| Problema | Solução |
|----------|---------|
| PostgreSQL não conecta | `sudo service postgresql start` |
| Porta ocupada | `lsof -ti :3000 \| xargs kill -9` |
| NPM erro | `rm -rf node_modules && npm install` |
| Build falha | `npm run build` (veja erros) |
| Página branca | Abra console (F12) e veja erros |

---

## 🚀 Tudo Pronto?

```bash
# Terminal 1
npm run start:dev

# Terminal 2
cd web && npm run dev

# Browser
http://localhost:5173
```

**Boa sorte! 🎊**

---

**Dúvidas?** Veja:
- `SETUP_COMPLETO.md` - Setup detalhado
- `IMPLEMENTACAO_COMPLETA.md` - Documentação Backend
- `web/README.md` - Documentação Frontend
- `TESTE_RAPIDO.md` - Exemplos de API
