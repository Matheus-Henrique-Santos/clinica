# ZenFisio

[![CI](https://github.com/Matheus-Henrique-Santos/clinica/actions/workflows/ci.yml/badge.svg)](https://github.com/Matheus-Henrique-Santos/clinica/actions/workflows/ci.yml)

Sistema de gestão para clínicas de fisioterapia: agenda de atendimentos, cadastro de pacientes e profissionais, prontuário (evoluções), lembretes por e-mail e relatórios em Excel/PDF. Multi-clínica: cada usuário pertence a uma clínica e só enxerga os dados dela.

> Projeto em evolução ativa. O que já existe e o que vem a seguir está no [ROADMAP](ROADMAP.md).

## Stack

| Camada | Tecnologias |
| --- | --- |
| API | NestJS 11, TypeScript, TypeORM 0.3, PostgreSQL, Passport JWT, CASL, Bull (Redis), Nodemailer, ExcelJS, PDFKit |
| Web | React 19, Vite, Tailwind CSS 4, TanStack Query, Zustand, React Hook Form + Zod, React Router |
| Qualidade | ESLint (type-checked) + Prettier, Jest, oxlint, GitHub Actions |

## Arquitetura

```mermaid
flowchart LR
  web[Web React/Vite] -->|REST + JWT| api[API NestJS]
  api --> pg[(PostgreSQL)]
  api --> redis[(Redis / Bull)]
  redis --> worker[Jobs de lembrete] --> smtp[SMTP]
```

A API é organizada por módulos de domínio em `src/modules`:

| Módulo | Responsabilidade |
| --- | --- |
| `auth` | Cadastro, login, JWT e regras de permissão (CASL) |
| `clinics` | Clínica e dono; quem cria a clínica vira `clinic_owner` |
| `professionals` / `patients` | Cadastros vinculados à clínica, com conta de acesso opcional |
| `appointments` | Agenda: conflito de profissional e de sala, transições de status |
| `evolution` | Prontuário: evoluções por paciente e por atendimento |
| `notifications` | Fila Bull com confirmação, cancelamento e lembrete 24 h antes |
| `reports` | Relatórios de agenda, financeiro e por profissional em Excel/PDF |

Todas as rotas de dados ficam sob `/clinics/:clinicId/...` e passam por `JwtAuthGuard` + `ClinicMembershipGuard`, que recusa (403) qualquer `clinicId` diferente do vínculo do usuário. As consultas dos serviços também filtram por `clinicId`, então um id de outra clínica responde 404. Os papéis e o que cada um pode fazer estão em [docs/permissoes.md](docs/permissoes.md).

### Decisões

- **Cadastro público sempre cria paciente.** O papel nunca vem do cliente; vira `clinic_owner` só quem cria uma clínica, e os demais papéis são atribuídos dentro da clínica.
- **Agenda sem sobreposição por padrão.** Profissional e sala não podem ter dois atendimentos ativos (pendente/confirmado) com intervalo sobreposto. A capacidade simultânea configurável está no roadmap.
- **Status com transições explícitas** (`pending → confirmed → completed/no_show`, cancelamento antes da conclusão); "excluir" um agendamento cancela, não apaga.
- **Notificação não derruba a operação.** Falha ao enfileirar e-mail é registrada, e a mudança de status continua valendo.

## Como rodar

Pré-requisitos: Node 22+, PostgreSQL 14+ e Redis.

```bash
# API
cp .env.example .env          # ajuste credenciais do banco e JWT_SECRET
npm ci
npm run start:dev             # http://localhost:3000

# Web
cd web
cp .env.example .env.local    # VITE_API_URL=http://localhost:3000
npm ci
npm run dev                   # http://localhost:5173
```

> Docker Compose com Postgres, Redis e Mailpit, migrations e dados fictícios chegam no item C2 do roadmap.

## Qualidade

```bash
npm run lint        # ESLint sem warnings
npm run typecheck   # tsc
npm test            # testes unitários (Jest)
cd web && npm run lint && npm run build
```

O CI roda os mesmos comandos em todo push e pull request.

## Principais rotas da API

| Método | Rota | Descrição |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login` | Cadastro e login (retorna `access_token`) |
| GET | `/auth/profile` | Usuário autenticado |
| POST/GET/PUT/DELETE | `/clinics`, `/clinics/:id` | Clínicas do dono |
| CRUD | `/clinics/:clinicId/patients` | Pacientes (`/search` para busca) |
| CRUD | `/clinics/:clinicId/professionals` | Profissionais |
| CRUD | `/clinics/:clinicId/appointments` | Agenda; `PUT /:id/status` muda status; `GET /available-slots/:professionalId` lista horários livres |
| CRUD | `/clinics/:clinicId/evolutions` | Evoluções; filtros por paciente e por atendimento |
| GET | `/clinics/:clinicId/reports/{appointments,financial,professionals}/{excel,pdf}` | Relatórios |

## Licença

Código de uso pessoal e de portfólio; todos os direitos reservados.
