# 🧘 ZenFisio - Frontend React

Frontend web profissional para o sistema de gerenciamento de clínicas ZenFisio.

## 🚀 Início Rápido

### 1. Instalar Dependências
```bash
npm install
```

### 2. Configurar Variáveis de Ambiente
```bash
cp .env.example .env.local
```

Editar `.env.local`:
```env
VITE_API_URL=http://localhost:3000
```

### 3. Rodar em Desenvolvimento
```bash
npm run dev
```

Acesse: `http://localhost:5173`

### 4. Build para Produção
```bash
npm run build
```

## 📊 Stack Técnico

- **React 18** + Vite
- **TypeScript 5** (strict mode)
- **Tailwind CSS** + shadcn/ui inspired
- **TanStack Query** (React Query)
- **Zustand** (State management)
- **React Hook Form** + Zod (Form validation)
- **Lucide Icons** (SVG icons)
- **Axios** (HTTP client)

## 🏗️ Estrutura do Projeto

```
src/
├── components/
│   ├── common/        (Header, Sidebar)
│   ├── ui/           (Button, Card, Input, Label)
│   └── auth/         (ProtectedRoute)
├── pages/            (Login, Register, Dashboard, Appointments, etc)
├── services/         (API clients)
├── hooks/            (useAuth, etc)
├── store/            (Zustand stores)
├── types/            (TypeScript types)
├── utils/            (Helpers)
└── main.tsx
```

## 📄 Páginas Implementadas

### 🔐 Autenticação
- **Login** (`/login`) - Entrada no sistema
- **Register** (`/register`) - Criação de conta

### 📱 Dashboard
- **Dashboard** (`/dashboard`) - Overview do sistema

### 🗓️ Agenda
- **Appointments** (`/appointments`) - Gerenciar agendamentos
- Filtros por data e status
- Visualização de consultas

### 👥 Dados
- **Patients** (`/patients`) - CRUD de pacientes
- **Professionals** (`/professionals`) - Gerenciar profissionais
- **Evolutions** (`/evolutions`) - Prontuários eletrônicos

### 📊 Relatórios
- **Reports** (`/reports`) - Download de Excel/PDF
  - Relatório de agendamentos
  - Relatório financeiro
  - Relatório de profissionais

## 🔐 Segurança

- JWT Authentication com localStorage
- Protected Routes com verificação de token
- Interceptors de API para refresh de sessão
- TypeScript strict mode para type safety

## 🎨 UI/UX

- Design system consistente
- Componentes reutilizáveis (Button, Card, Input)
- Tailwind CSS para responsividade
- Suporte a dark mode via CSS variables
- Lucide icons para ícones SVG

## 🧪 Testes

```bash
# Future: adicionar testes E2E com Playwright
npm run test

# Coverage
npm run test:cov
```

## 📝 Scripts Disponíveis

```bash
npm run dev       # Desenvolvimento com hot reload
npm run build     # Build otimizado para produção
npm run preview   # Preview local do build
npm run lint      # ESLint check (futuro)
npm run format    # Prettier format (futuro)
```

## 🔗 Integração com Backend

O frontend se conecta à API NestJS em `http://localhost:3000` (configurável via `.env.local`)

### Endpoints Principais
- `POST /auth/register` - Registrar usuário
- `POST /auth/login` - Login
- `GET /auth/profile` - Perfil do usuário
- `GET|POST /clinics/:clinicId/appointments` - Agendamentos
- `GET|POST /clinics/:clinicId/patients` - Pacientes
- `GET /clinics/:clinicId/reports/*` - Relatórios

## 📦 Dependências Principais

```json
{
  "@tanstack/react-query": "latest",
  "@hookform/resolvers": "latest",
  "axios": "latest",
  "class-variance-authority": "latest",
  "clsx": "latest",
  "lucide-react": "latest",
  "react-hook-form": "latest",
  "react-router-dom": "latest",
  "zod": "latest",
  "zustand": "latest"
}
```

## 🚀 Deploy

### Vercel
```bash
npm run build
# Vercel auto-detecta build e deploy
```

### Railway / Render
```bash
# Configurar VITE_API_URL como variável de ambiente
npm run build
```

## 📚 Próximos Passos

- [ ] Testes E2E com Playwright
- [ ] Testes unitários com Vitest
- [ ] Dark mode toggle completo
- [ ] PWA (Progressive Web App)
- [ ] Internacionalização (i18n)
- [ ] Analytics integrado

## 💬 FAQ

**P: Como fazer login?**
R: Registre uma conta em `/register` ou use credenciais de teste.

**P: Posso rodar sem backend?**
R: Não, o frontend precisa da API NestJS. Inicie o backend com `npm run start:dev`.

---

**Feito com ❤️ para ZenFisio** 🧘
