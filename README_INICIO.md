# 🚀 ZenFisio - Backend Completo

Bem-vindo! Você tem um backend robusto e profissional pronto para receber o frontend.

---

## ⚡ Quick Start (2 minutos)

### 1. Instalar Dependências
```bash
npm install
```

### 2. Configurar Banco de Dados
```bash
# Criar usuário e banco PostgreSQL
sudo -u postgres psql
CREATE USER clinica_user WITH PASSWORD 'clinica_password';
CREATE DATABASE clinica_db OWNER clinica_user;
\q
```

### 3. Variáveis de Ambiente
```bash
cp .env.example .env
# Editar .env com suas configurações
```

### 4. Rodar
```bash
npm run start:dev
```

Pronto! Server rodando em `http://localhost:3000`

---

## 📖 Documentação

### Para Entender o Projeto
1. **Leia primeiro**: `IMPLEMENTACAO_COMPLETA.md` - Overview completo
2. **Para testar API**: `TESTE_RAPIDO.md` - 50+ exemplos de curl
3. **Para permissões**: `CASL_USAGE.md` - Como usar roles

### Para Frontend
1. **Stack recomendada**: `FRONTEND_DEBATE.md`
2. **Endpoints disponíveis**: `MODULOS_COMPLETOS.md`

---

## 🏗️ Arquitetura (Em Poucas Palavras)

```
├── 5 Roles (admin, clinic_owner, professional, receptionist, patient)
├── Multi-tenancy por clinicId
├── 8 módulos independentes
├── Autenticação JWT 24h
├── Permissões com CASL
├── Email assíncrono (Bull + Redis)
└── Relatórios (Excel + PDF)
```

### Dados Principais
- **Appointment** (agendamento)
  - 7 status: pending, confirmed, completed, cancelled, no_show, no_show_without_warning, rescheduled
  - Validação de conflito (profissional + sala)
  - Suporte a recorrência (preparado)

- **Evolution** (prontuário)
  - Notas clínicas por consulta
  - Espaço para diagnóstico, tratamento, observações

- **Notifications** (email automático)
  - Confirmação quando appointment é confirmado
  - Lembrete 1 hora antes
  - Cancelamento se agendamento for cancelado

---

## 🔐 Autenticação

### Flow Padrão
```bash
# 1. Registrar
POST /auth/register
{
  "email": "usuario@email.com",
  "password": "senha123",
  "firstName": "João",
  "lastName": "Silva"
}

# 2. Login
POST /auth/login
{
  "email": "usuario@email.com",
  "password": "senha123"
}
→ Retorna: { access_token: "jwt..." }

# 3. Usar Token em Headers
Authorization: Bearer {access_token}
```

### Roles Disponíveis
- `admin` - Acesso total
- `clinic_owner` - Gerencia sua clínica
- `professional` - Vê seus agendamentos
- `receptionist` - Gerencia pacientes e agendamentos
- `patient` - Vê seus dados e agendamentos

---

## 📊 Principais Endpoints

| Recurso | POST | GET | PUT | DELETE |
|---------|------|-----|-----|--------|
| Clinics | ✅ | ✅ | ✅ | ✅ |
| Professionals | ✅ | ✅ | ✅ | ✅ |
| Patients | ✅ | ✅ | ✅ | ✅ |
| Appointments | ✅ | ✅ | ✅ | ✅ |
| Evolutions | ✅ | ✅ | ✅ | ✅ |
| Reports | - | ✅ (Excel/PDF) | - | - |

---

## 🧪 Testar Agora

### Teste Completo (5 minutos)
```bash
# 1. Registrar usuário
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "teste@teste.com",
    "password": "senha123",
    "firstName": "Teste",
    "lastName": "Sistema"
  }'

# 2. Login e copiar token
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "teste@teste.com",
    "password": "senha123"
  }'

# 3. Criar clínica
export TOKEN="seu_token"
curl -X POST http://localhost:3000/clinics \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Clínica Teste",
    "email": "clinica@teste.com",
    "phone": "11999999999"
  }'
```

Ver `TESTE_RAPIDO.md` para mais exemplos!

---

## 📈 Funcionalidades

✅ **Autenticação**
- JWT + Passport
- 5 roles com permissões
- CASL integrado

✅ **Gerenciar Clínicas**
- Multi-tenancy completa
- Freemium (limite de profissionais, pacientes, salas)

✅ **Agenda (⭐ CORE)**
- Criar agendamentos
- Detectar conflitos (profissional + sala)
- Filtrar por data, status, paciente, profissional
- Horários disponíveis
- State machine de status

✅ **Pacientes**
- Dados médicos (convênio, contato emergência)
- Buscar por nome/CPF
- Soft delete

✅ **Profissionais**
- Horários de trabalho configuráveis
- Specialties
- CREFITO, CRP, etc

✅ **Prontuário (Evolution)**
- Notas clínicas por consulta
- Achados, diagnóstico, tratamento
- Preparado para anexos/documentos

✅ **Email Automático**
- Confirmação de agendamento
- Lembrete 1 hora antes
- Cancelamento
- Fila assíncrona com retry

✅ **Relatórios**
- Agendamentos (Excel/PDF)
- Financeiro (Excel/PDF)
- Por Profissional (Excel/PDF)
- Download direto

---

## 🚀 Próximo Passo: Frontend

Você tem dois caminhos:

### Opção 1: Implementar Frontend Web (React)
Use o plano em `FRONTEND_DEBATE.md`
- React 18 + Vite
- Tailwind + shadcn/ui
- TanStack Query + Zustand
- Textos 100% português

### Opção 2: Primeiro Adicionar Mais Backend (Opcional)
- Sistema de payment
- SMS reminders
- Integração Google Calendar
- Mobile app (React Native)

---

## 📚 Estrutura de Pastas

```
src/
├── modules/               # Módulos de negócio
│   ├── auth/             # JWT + Roles + CASL
│   ├── clinics/
│   ├── professionals/
│   ├── patients/
│   ├── appointments/     # ⭐ Core (agenda)
│   ├── evolution/        # Prontuário
│   ├── reports/          # Excel/PDF
│   └── notifications/    # Email + Bull
├── shared/
│   ├── guards/           # JWT + CASL
│   ├── decorators/       # @CurrentUser
│   └── filters/          # Exception handling
├── config/
│   ├── database.config.ts
│   └── index.ts
└── main.ts
```

---

## 🔧 Comandos Úteis

```bash
# Desenvolvimento
npm run start:dev      # Com hot reload
npm run start         # Produção

# Build
npm run build         # Compilar

# Testes (futuros)
npm run test          # Jest tests
npm run test:e2e      # E2E tests

# Lint
npm run lint          # ESLint
npm run format        # Prettier
```

---

## ⚙️ Variáveis de Ambiente

```env
# Banco de Dados
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USER=clinica_user
DATABASE_PASSWORD=clinica_password
DATABASE_NAME=clinica_db

# JWT
JWT_SECRET=your_secret_key_here
JWT_EXPIRATION=24h

# Email (SMTP)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=seu_email@gmail.com
SMTP_PASSWORD=sua_app_password
SMTP_FROM=noreply@zenfisio.com

# Redis (para Queue)
REDIS_HOST=localhost
REDIS_PORT=6379

# Ambiente
NODE_ENV=development
```

---

## 🎯 Roadmap Completo

- ✅ Phase 1: CASL (Permissões) - **PRONTO**
- ✅ Phase 2: Email + Bull Queue - **PRONTO**
- ✅ Phase 3: Prontuário Eletrônico - **PRONTO**
- ✅ Phase 4: Relatórios (Excel/PDF) - **PRONTO**
- ⏭️ Phase 5: Frontend Web (React) - **PRÓXIMO**
- 📋 Phase 6: Frontend Mobile (React Native) - **FUTURO**

---

## 💬 Perguntas Frequentes

**P: Como adicionar novos campos a um modelo?**
R: Edite a entity, rode migration (TypeORM sync: true), redeploy.

**P: Como proteger uma rota com permissions?**
R: Use `@UseGuards(CaslGuard)` + `@CheckAbility({ action: 'read', subject: 'Patient' })`

**P: Posso rodar sem Redis?**
R: Sim, mas emails ficarão síncronos. Configure Redis depois.

**P: E para produção?**
R: Use `npm run build`, configure PostgreSQL remoto, Redis, SMTP real. Deploy em Railway/Render.

---

## 🎓 Próximas Leituras

1. `IMPLEMENTACAO_COMPLETA.md` - Overview técnico
2. `FRONTEND_DEBATE.md` - Plano para React
3. `TESTE_RAPIDO.md` - Exemplos de API
4. Código em `src/` - Bem documentado e SOLID

---

**Tudo pronto! 🚀 Boa codificação!**

Dúvidas? Verifique o código — é bem estruturado e comentado.
