# controlador_agendas — Web

Interface web do controlador_agendas (React 19 + Vite + Tailwind CSS 4). Consome a API descrita no [README principal](../README.md).

```bash
cp .env.example .env.local   # VITE_API_URL=http://localhost:3000
npm ci
npm run dev                  # http://localhost:5173
npm run lint && npm run build
```

| Pasta | Conteúdo |
| --- | --- |
| `src/pages` | Telas (login, cadastro, painel, agenda, pacientes, profissionais, evoluções, relatórios) |
| `src/components` | Componentes de UI e modais de formulário |
| `src/services` | Cliente HTTP (axios) por recurso |
| `src/store` | Estado global com Zustand (sessão, toasts) |
| `src/types` | Tipos compartilhados com a API |

O design system (tokens, componentes acessíveis, modo escuro) está descrito em [docs/design-system.md](../docs/design-system.md).
