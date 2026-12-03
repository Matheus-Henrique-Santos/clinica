# 🗺️ Roadmap ZenFisio

## Phase 1: MVP Backend (Semanas 1-2)

### Semana 1: Foundations
- [x] Setup NestJS
- [x] Estrutura SOLID
- [x] Auth (JWT + Login/Register)
- [ ] PostgreSQL setup local
- [ ] Criar migrations automáticas

### Semana 2: Core Modules
- [ ] **Clinics Module**
  - [ ] Create clinic (validar owner)
  - [ ] List clinics
  - [ ] Update clinic
  - [ ] Delete clinic
  - [ ] Teste unitário

- [ ] **Professionals Module**
  - [ ] CRUD
  - [ ] Validar horários de trabalho
  - [ ] Listar por clínica
  - [ ] Teste

- [ ] **Patients Module**
  - [ ] CRUD
  - [ ] Validar CPF
  - [ ] Link pra clínica
  - [ ] Teste

- [ ] **Appointments Module** (⭐ PRIORITY)
  - [ ] Create appointment
  - [ ] Validar conflito de horário
  - [ ] Update appointment
  - [ ] Change status
  - [ ] List com filtros
  - [ ] Delete appointment
  - [ ] Teste

---

## Phase 2: Segurança & Permissões (Semana 3)

### Implementar CASL
- [ ] Setup CASL
- [ ] Definir roles: admin, clinic_owner, professional, receptionist, patient
- [ ] Guards nas rotas
  - Admin: pode tudo
  - Clinic Owner: vê sua clínica
  - Professional: vê seus agendamentos + pacientes
  - Receptionist: marca agendamentos
  - Patient: vê seus agendamentos (depois)

- [ ] Validar clinicId em cada requisição
- [ ] Teste de permissões

---

## Phase 3: Lembretes & Email (Semana 4)

- [ ] Criar Email Service
- [ ] Configurar SMTP/Gmail
- [ ] Bull Queue integrado
- [ ] Job: SendAppointmentReminder
  - [ ] Envia 24h antes
  - [ ] Marcar como enviado
  - [ ] Retry em caso de falha

- [ ] Teste de email
- [ ] Template HTML

---

## Phase 4: Relatórios (Semana 5)

- [ ] Reports Service
- [ ] Excel report
  - [ ] Agendamentos por período
  - [ ] Por profissional
  - [ ] Por paciente
  
- [ ] PDF report
- [ ] Financeiro básico
  - [ ] Registrar valor do agendamento
  - [ ] Marcar como pago
  - [ ] Gerar relatório financeiro

---

## Phase 5: Prontuário Eletrônico (Semana 6)

- [ ] Evolution Entity
  - [ ] Texto da evolução
  - [ ] Data
  - [ ] Profissional
  
- [ ] Create evolution
- [ ] List evolutions por paciente
- [ ] Upload de documentos (opcional v1)

---

## Phase 6: Freemium & Planos (Semana 7)

- [ ] Plans Entity
  - Free, Pro, Enterprise
  
- [ ] Subscription logic
  - Limitar pacientes
  - Limitar profissionais
  - Limitar features
  
- [ ] Checkout integration (Stripe/PagSeguro - depois)

---

## Phase 7: Frontend Web (React) (Semanas 8-10)

- [ ] Setup React + Vite
- [ ] Auth pages
  - [ ] Login
  - [ ] Register
  - [ ] Forgot password

- [ ] Dashboard
  - [ ] Menu lateral
  - [ ] Avatar do usuário
  
- [ ] Agenda (⭐ PRIORITY)
  - [ ] Calendário visual
  - [ ] Cores por status
  - [ ] Criar agendamento (form)
  - [ ] Editar agendamento
  - [ ] Drag-drop horário (nice-to-have v1)
  - [ ] Filtros

- [ ] Pacientes
  - [ ] CRUD
  - [ ] Buscar
  
- [ ] Profissionais
  - [ ] CRUD
  
- [ ] Clínica settings
  - [ ] Config geral
  - [ ] Salas
  - [ ] Horários

---

## Phase 8: Frontend Mobile (React Native) (Semanas 11-12)

- [ ] Setup React Native + Expo
- [ ] Share types com web (monorepo)
- [ ] Auth
- [ ] Agenda (dia/semana)
- [ ] Criar agendamento simples
- [ ] Notificações push (depois)

---

## 🔄 Continuous Improvements

### Testing
- [ ] Unit tests (Auth, Appointments)
- [ ] E2E tests (API completa)
- [ ] Coverage > 80%

### DevOps
- [ ] Docker compose (local)
- [ ] CI/CD (GitHub Actions)
- [ ] Deploy staging
- [ ] Deploy production

### Analytics
- [ ] Logging estruturado
- [ ] Sentry (error tracking)
- [ ] DataDog (monitoring)

### Performance
- [ ] Caching (Redis)
- [ ] Pagination em listas
- [ ] Query optimization
- [ ] CDN pra imagens

---

## 📊 Priority Matrix

| Feature | Importância | Complexidade | Priority |
|---------|-------------|-------------|----------|
| Auth | Alta | Baixa | 🔴 1 |
| Appointments | Alta | Alta | 🔴 2 |
| Permissions | Alta | Média | 🟠 3 |
| Email Reminders | Média | Média | 🟠 4 |
| Relatórios | Média | Média | 🟡 5 |
| Prontuário | Média | Média | 🟡 6 |
| Freemium | Média | Alta | 🟡 7 |
| Frontend Web | Alta | Alta | 🔴 8 |
| Frontend Mobile | Média | Alta | 🟡 9 |
| Reconhecimento Facial | Baixa | Alta | 🟢 10 |

---

## 🎯 Métricas de Sucesso

- ✅ MVP com auth + agendamentos rodando
- ✅ 100% das regras de negócio implementadas no backend
- ✅ Tests com +80% coverage
- ✅ API documentada (Swagger)
- ✅ Performance <200ms em queries
- ✅ Zero downtime deploy

---

## 📝 Notas Importantes

1. **Começar pelo backend**: Tudo precisa da API primeiro
2. **Testar tudo**: Cada feature tem teste antes de passar pro próximo
3. **Documentar**: README dos módulos, comentários em lógica complexa
4. **Securidade**: Review de segurança antes de features críticas
5. **UX first**: Pensar na experiência do usuário desde o design do backend

---

**Last Update**: 2026-08-15
**Status**: 🟢 Ready to Start

