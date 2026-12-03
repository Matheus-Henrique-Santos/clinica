# 🎨 Estratégia Frontend - ZenFisio

## Padrão de Mercado + Simplicidade

### Stack Definida
- **Framework**: React 18 (Vite)
- **Styling**: Tailwind CSS + shadcn/ui
- **State**: TanStack Query + Zustand
- **Forms**: React Hook Form + Zod
- **Roteamento**: React Router v6
- **Build/Deploy**: Vite + Vercel/Railway
- **Testing**: Vitest + React Testing Library

### Princípios
✅ Zero TypeScript complaints  
✅ Componentes reutilizáveis (shadcn/ui ready)  
✅ Dados sempre fresh (TanStack Query)  
✅ Estado simples e previsível (Zustand)  
✅ Mobile-first responsive  
✅ Performance first (lazy loading, code split)  

### Estrutura de Pastas (Profissional)
```
src/
├── pages/              # Rotas principais
│   ├── auth/          # Login, Register
│   ├── dashboard/     # Overview
│   ├── clinics/       # CRUD clínicas
│   ├── professionals/ # Gerenciar profissionais
│   ├── patients/      # Pacientes
│   ├── appointments/  # Agenda (⭐ core)
│   └── evolution/     # Prontuário
│
├── components/
│   ├── ui/            # shadcn - Botão, Input, Dialog, etc
│   ├── forms/         # FormLogin, FormPatient, etc
│   ├── tables/        # TableAppointments, etc
│   └── layout/        # Navbar, Sidebar, Footer
│
├── hooks/
│   ├── useAuth.ts
│   ├── useAppointments.ts
│   ├── usePatients.ts
│   └── useMe.ts (session)
│
├── services/
│   └── api.ts         # Cliente HTTP + endpoints
│
├── store/
│   ├── authStore.ts
│   ├── clinicStore.ts
│   └── uiStore.ts
│
├── types/
│   └── index.ts       # Tipos do backend
│
├── utils/
│   ├── format.ts      # Formatação (data, moeda, etc)
│   ├── validation.ts  # Schemas Zod
│   └── constants.ts   # Enums, mensagens
│
└── App.tsx
```

### Agenda Visual (Componente Core)
- Vista semanal/diária
- Drag-drop para reagendar
- Cores por status (pending/confirmed/completed)
- Filter: profissional, sala, paciente
- Mobile: lista ao invés de grid

### Validações Zod (Português)
```typescript
const appointmentSchema = z.object({
  patientId: z.string().min(1, 'Paciente obrigatório'),
  startTime: z.date().min(new Date(), 'Data/hora no passado'),
  notes: z.string().max(500, 'Máximo 500 caracteres'),
})
```

### Textos UI (100% Português)
- Botões: "Salvar", "Cancelar", "Agendar"
- Erros: "Horário indisponível"
- Placeholders: "Buscar paciente..."
- Validações: "Campo obrigatório"

### Deployment
- Frontend: Vercel
- Backend: Railway/Render
- Domain: zenfisio.com

### Performance Targets
- Lighthouse: 90+
- LCP: < 2.5s
- INP: < 200ms
- CLS: < 0.1

---

**Status**: Pronto para implementação após fases 1-4
