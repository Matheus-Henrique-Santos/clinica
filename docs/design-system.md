# Design system — controlador_agendas Web

Tudo vive em `web/src/index.css` (tokens) e `web/src/components/ui` (componentes). As telas não usam paletas cruas do Tailwind (`blue-600`, `slate-200`…): usam os tokens abaixo, o que mantém uma única cor primária e faz o modo escuro funcionar sem `dark:` espalhado.

## Tokens

| Grupo | Token | Uso |
|---|---|---|
| Primária (teal) | `primary-50…950` — base `#0F766E` (700) e `#14B8A6` (500) | Ação principal, item ativo, foco |
| Acento (coral) | `accent-50…950` — base `#F97362` (500) | Destaques pontuais (avatar, 404, status "remarcado") |
| Estado | `success-*`, `warning-*`, `danger-*` | Badges, toasts, ações destrutivas |
| Superfícies | `bg-canvas`, `bg-surface`, `bg-surface-muted`, `border-line` | Fundo da página, cards/modais, áreas secundárias, bordas |
| Texto | `text-fg`, `text-fg-muted`, `text-fg-subtle` | Títulos/corpo, texto secundário, legendas/placeholder |
| Raio | `rounded-control` (12px), `rounded-card` (16px), `rounded-panel` (20px) | Inputs/botões, cards, modais/drawers |
| Sombra | `shadow-card`, `shadow-overlay` | Cards, camadas flutuantes |

Fonte: **Plus Jakarta Sans** (variável, empacotada com `@fontsource`, sem CDN). Superfícies e textos mudam via variáveis CSS sob `.dark`; a classe é aplicada antes da primeira pintura (script em `index.html`) e segue o sistema até o usuário escolher um tema. Animações respeitam `prefers-reduced-motion`.

Contraste: `src/test/tokens.test.ts` calcula a razão WCAG dos pares usados (texto × superfície/fundo nos dois temas, botões primário e de perigo) e falha abaixo de 4.5:1.

## Componentes

| Componente | Regras |
|---|---|
| `Button` | `primary` é o único botão preenchido em teal — **uma ação principal por tela**. `secondary` (teal suave), `outline` e `ghost` para o resto; `danger-soft` para ações destrutivas em linha (cancelar, faltou, excluir) e `danger` só na confirmação. `type="button"` por padrão (formulários usam `type="submit"` explícito); `loading` desabilita e marca `aria-busy`. Para links com cara de botão use `buttonVariants()` no `<Link>` — nunca `<button>` dentro de `<a>`. |
| `Card` | Superfície padrão de conteúdo. |
| `Modal` / `Drawer` | Radix Dialog: foco preso e devolvido, Esc e clique fora fecham, scroll travado, título/descrição ligados por `aria-*`. Ações vão no `footer`. |
| `ConfirmDialog` | Confirmação destrutiva; não fecha enquanto a ação roda. |
| `Field` + `Input`/`Select`/`Textarea` | `Field` liga label, dica e erro ao controle (`id`, `aria-invalid`, `aria-describedby`, `aria-required`). `Select` é nativo estilizado (teclado e seletor mobile de graça). |
| `Badge` | Tons `neutral`, `primary`, `accent`, `success`, `warning`, `danger`; `dot` para status. |
| `EmptyState`, `Skeleton`/`CardGridSkeleton` | Lista vazia com chamada para ação; carregamento anunciado uma vez (`role="status"`). |
| `Toaster` | Região `aria-live` sempre montada; erro usa `role="alert"`. |
| `AppShell` | Barra lateral fixa no desktop e menu deslizante (dialog) no mobile, item ativo com `aria-current="page"`, usuário, sair e alternância de tema. |
| `PageHeader` | Título, descrição, ícone e ações de cada tela. |

## Testes

`cd web && npm test` (Vitest + Testing Library + jsdom). Cada componente interativo tem teste de comportamento e passa pelo axe-core (`src/test/axe.ts`); o contraste é coberto pelo teste de tokens porque o jsdom não calcula estilos.
