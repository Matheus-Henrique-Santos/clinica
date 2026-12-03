# ZenFisio - Setup & Development Guide

## 📋 Requisitos

- Node.js v18+
- npm v9+
- PostgreSQL v13+
- Redis (opcional, para fila de jobs)

## 🚀 Instalação Rápida

### 1. Clonar e entrar no diretório
```bash
cd /var/www/projects/clinica
```

### 2. Instalar dependências (já feito, mas se precisar reinstalar)
```bash
npm install
```

### 3. Configurar banco de dados PostgreSQL

```bash
# Criar usuário e banco
sudo -u postgres psql

postgres=# CREATE USER clinica_user WITH PASSWORD 'clinica_password';
postgres=# CREATE DATABASE clinica_db OWNER clinica_user;
postgres=# GRANT ALL PRIVILEGES ON DATABASE clinica_db TO clinica_user;
postgres=# \q
```

### 4. Rodar o servidor
```bash
npm run start:dev
```

Servidor estará rodando em `http://localhost:3000`

---

## 📁 Estrutura do Projeto

```
src/
├── auth/                  # Autenticação + Permissões
│   ├── dto/
│   ├── entities/
│   ├── strategies/
│   ├── services/
│   ├── controllers/
│   └── auth.module.ts
├── modules/               # Módulos de negócio
│   ├── appointments/      # Agendamentos (core)
│   ├── clinics/           # Clínicas
│   ├── patients/          # Pacientes
│   ├── professionals/     # Profissionais
│   └── reports/           # Relatórios
├── shared/                # Compartilhado
│   ├── decorators/
│   ├── filters/
│   ├── guards/
│   ├── interceptors/
│   └── exceptions/
├── config/                # Configurações
├── database/              # Migrations + Seeders
└── main.ts                # Entry point
```

---

## 🔐 Endpoints Iniciais

### Auth
```
POST   /auth/register          - Registrar novo usuário
POST   /auth/login             - Login (retorna JWT token)
GET    /auth/profile           - Ver perfil (requer JWT)
```

### Exemplo de uso
```bash
# Registrar
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@zenfisio.com",
    "password": "senha123",
    "firstName": "Admin",
    "lastName": "Clínica"
  }'

# Login
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@zenfisio.com",
    "password": "senha123"
  }'

# Usar token
curl -X GET http://localhost:3000/auth/profile \
  -H "Authorization: Bearer <seu_token_aqui>"
```

---

## 🛠️ Scripts Disponíveis

```bash
# Desenvolvimento
npm run start:dev       # Rodar com auto-reload

# Produção
npm run build           # Build do projeto
npm run start           # Rodar versão compilada

# Testes
npm run test            # Rodar testes unitários
npm run test:e2e        # Rodar testes e2e

# Linting
npm run lint            # Verificar código
npm run format          # Formatar código
```

---

## 🗄️ TypeORM - Migrations e Seeds

```bash
# Criar migration
npx typeorm migration:create src/database/migrations/CreateUsersTable

# Rodar migrations
npm run typeorm migration:run

# Reverter última migration
npm run typeorm migration:revert

# Gerar migrations automáticas (sincroniza com entities)
npm run typeorm migration:generate src/database/migrations/Auto
```

---

## 📦 Stack Instalado

- **Framework**: NestJS
- **Database**: PostgreSQL + TypeORM
- **Auth**: JWT + Passport
- **Validation**: class-validator
- **Permissions**: CASL (preparado, não implementado ainda)
- **Email**: Nodemailer (preparado)
- **Queue**: Bull + Redis (preparado)
- **PDF/Excel**: PDFKit + ExcelJS (preparado)

---

## 🔑 Variáveis de Ambiente

Ver `.env.example` e copiar para `.env`

Principais:
- `DATABASE_URL` - Conexão com Postgres
- `JWT_SECRET` - Chave JWT (mude em produção!)
- `NODE_ENV` - 'development' ou 'production'
- `PORT` - Porta do servidor (default 3000)

---

## 🐛 Debugging

### Ver logs do banco
No `.env`, já está ativado `logging: true` para desenvolvimento.

### Ver requisições HTTP
```bash
# Com curl
curl -v http://localhost:3000/auth/profile

# No browser
DevTools → Network tab
```

---

## 📝 Próximos Passos

1. ✅ Setup básico done
2. ⏭️ Criar módulos de Clinics, Professionals, Patients, Appointments
3. ⏭️ Implementar CASL (permissões)
4. ⏭️ Email reminders
5. ⏭️ Agenda visual (frontend)

---

## ❓ Dúvidas?

Veja:
- NestJS docs: https://docs.nestjs.com
- TypeORM docs: https://typeorm.io
- CASL docs: https://casl.js.org

