# controlador_agendas

[![CI](https://github.com/Matheus-Henrique-Santos/clinica/actions/workflows/ci.yml/badge.svg)](https://github.com/Matheus-Henrique-Santos/clinica/actions/workflows/ci.yml)

Sistema de gestão para clínicas de fisioterapia: agenda interativa com feriados brasileiros, sobreposição e pacotes de sessões; prontuário SOAP com assinatura imutável; assistente de IA que corrige o texto, busca evidências no PubMed e responde perguntas sobre o histórico do paciente citando a fonte; painel do dia, lembretes por e-mail e relatórios em Excel/PDF. Multi-clínica: cada usuário pertence a uma clínica e só enxerga os dados dela.

Todas as etapas planejadas estão entregues, cada uma com testes e CI verde.

| Painel do dia                                                                                                | Agenda                                                                                       |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| ![Painel do dia com agenda, indicadores, próximos 7 dias e evoluções pendentes](docs/screenshots/painel.png) | ![Agenda semanal com atendimentos lado a lado por profissional](docs/screenshots/agenda.png) |
| **Prontuário**                                                                                               | **Modo escuro (visão do profissional)**                                                      |
| ![Prontuário com evoluções SOAP assinadas](docs/screenshots/prontuario.png)                                  | ![Painel no modo escuro](docs/screenshots/painel-escuro.png)                                 |

As capturas saem da clínica de demonstração (dados fictícios) e são geradas pelo próprio Playwright: `cd web && npm run screenshots`.

## Stack

| Camada      | Tecnologias                                                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API         | NestJS 12, TypeScript, TypeORM 0.3, PostgreSQL, Passport JWT, Bull (Redis), Nodemailer, ExcelJS, PDFKit                                                                         |
| Web         | React 19, Vite, Tailwind CSS 4 (tokens próprios), Radix Dialog, FullCalendar 6 (plugins MIT), TanStack Query, Zustand, React Hook Form + Zod, React Router                      |
| Qualidade   | ESLint (type-checked) + Prettier, Jest + Supertest (e2e em PostgreSQL), oxlint, Vitest + Testing Library + axe-core, Playwright (navegador contra a stack real), GitHub Actions |
| Infra local | Docker Compose: PostgreSQL 16 + pgvector, Redis, Mailpit                                                                                                                        |

## Arquitetura

```mermaid
flowchart LR
  web[Web React/Vite] -->|REST + JWT| api[API NestJS]
  api --> pg[(PostgreSQL)]
  api --> redis[(Redis / Bull)]
  redis --> worker[Jobs de lembrete] --> smtp[SMTP]
  api -->|texto mascarado| llm[Provedor de IA]
  api -->|E-utilities| pubmed[PubMed]
```

A API é organizada por módulos de domínio em `src/modules`:

| Módulo                       | Responsabilidade                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `auth`                       | Cadastro, login e JWT                                                                                                  |
| `clinics`                    | Clínica e dono; quem cria a clínica vira `clinic_owner`                                                                |
| `professionals` / `patients` | Cadastros vinculados à clínica, com conta de acesso opcional                                                           |
| `appointments`               | Agenda: marcação, remarcação, conflito de sala e transições de status                                                  |
| `availability`               | Jornada semanal, ausências, tipos de atendimento, capacidade simultânea e busca dos próximos horários livres           |
| `evolution`                  | Prontuário: evoluções por paciente e por atendimento                                                                   |
| `holidays`                   | Calendário de feriados nacionais (calculados localmente a partir da Páscoa), feriados locais e bloqueios da clínica    |
| `notifications`              | Fila Bull com confirmação, cancelamento e lembrete 24 h antes                                                          |
| `reports`                    | Relatórios de agenda (toda a equipe), financeiro e por profissional (só o dono) em Excel/PDF                           |
| `receipts`                   | Recibo em PDF da sessão realizada (dono e recepção), gerado aqui ou pelo doc-forge                                     |
| `dashboard`                  | Resumo do dia: agenda, indicadores, próximos 7 dias, faltas e evoluções pendentes                                      |
| `ai`                         | Gateway de IA (assistente SOAP, embasamento no PubMed, conversa sobre o paciente com pgvector) e registro de uso/custo |

Todas as rotas de dados ficam sob `/clinics/:clinicId/...` e passam por `JwtAuthGuard` + `ClinicMembershipGuard`, que recusa (403) qualquer `clinicId` diferente do vínculo do usuário. As consultas dos serviços também filtram por `clinicId`, então um id de outra clínica responde 404. A clínica nunca vem do corpo da requisição (campo extra → 400), e todo id referenciado no corpo — profissional, paciente, agendamento — é conferido pelo `ClinicReferences` contra a clínica da rota (422 se for de outra). Os papéis e o que cada um pode fazer estão em [docs/permissoes.md](docs/permissoes.md).

### Decisões

- **Cadastro público sempre cria paciente.** O papel nunca vem do cliente; vira `clinic_owner` só quem cria uma clínica, e os demais papéis são atribuídos dentro da clínica.
- **Uma regra de disponibilidade para buscar e para marcar.** A busca de horários livres e a validação de cada marcação/remarcação usam as mesmas funções puras (`src/modules/availability/domain`): dia fechado (feriado ou bloqueio) → jornada do profissional → ausência → capacidade. Assim todo horário oferecido pode de fato ser marcado (há teste que garante isso).
- **Sobreposição até a capacidade, com lock.** Cada profissional tem `maxConcurrentAppointments` (1 = sem sobreposição; ex.: 3 no Pilates em grupo). A capacidade é comparada com o pico de atendimentos ativos que se sobrepõem no intervalo (encostar 09:00–10:00 em 10:00–11:00 não conta). A checagem e o `INSERT` rodam na mesma transação sob `pg_advisory_xact_lock` por profissional, então duas requisições simultâneas nunca ocupam a última vaga — coberto por e2e com chamadas paralelas. Sala continua com um atendimento por vez.
- **Horário de parede no fuso da clínica.** A jornada é `HH:MM` local e cada clínica tem `timeZone` IANA (padrão `America/Sao_Paulo`; Manaus e Rio Branco funcionam). A conversão usa o banco de fusos do Node (`Intl`), sem offset fixo no código. Jornada não configurada não é imposta na marcação (cadastros antigos seguem funcionando), mas a busca não oferece horários.
- **Status com transições explícitas** (`pending → confirmed → completed/no_show`, cancelamento antes da conclusão); "excluir" um agendamento cancela, não apaga.
- **Vincular conta nunca "rouba" usuário nem herda senha.** Cadastrar profissional ou recepção com um e-mail que já tem conta só vincula se ela estiver livre; conta de outra clínica ou de administrador responde 409. Quem entra na equipe recebe sempre uma senha nova e as sessões antigas caem, porque ninguém confirma o e-mail ao se cadastrar e a senha anterior pode ser conhecida por outra clínica. Paciente não ganha login. Quem já pertence a uma clínica não abre outra.
- **Schema só por migrations.** `synchronize` fica desligado em todos os ambientes; o CI falha se as entidades divergirem das migrations (`npm run migration:check`).
- **Configuração validada no boot.** Variáveis de ambiente são validadas com class-validator; a API não sobe com configuração inválida e, em produção, recusa `JWT_SECRET` curto ou de exemplo.
- **Interface com design system próprio.** Paleta teal + coral em tokens, cantos arredondados, Plus Jakarta Sans e modo escuro; uma única cor de botão primário e componentes acessíveis (Radix Dialog, `Field` com `aria-*`) testados com axe-core. Guia em [docs/design-system.md](docs/design-system.md).
- **Feriados calculados, não baixados.** Os nacionais fixos (incluindo 20 de novembro desde 2024) e os móveis (Carnaval, Sexta-feira Santa e Corpus Christi, a partir da data da Páscoa pelo algoritmo de Meeus/Jones/Butcher) são calculados no código, sem API externa, e testados ano a ano. Datas de feriado são datas civis `AAAA-MM-DD`, nunca instantes com fuso. Carnaval e Corpus Christi são ponto facultativo: cada clínica escolhe se fecha (`observesOptionalHolidays`). Feriados estaduais/municipais (podem repetir todo ano) e bloqueios por período são cadastrados pelo dono ou pela recepção.
- **Agenda interativa sobre as mesmas regras da API.** A tela de agenda usa FullCalendar (só os plugins MIT: dia, semana, mês e lista) com o tema do design system. Arrastar ou redimensionar um atendimento chama a mesma rota de remarcação; se a API recusar (dia fechado, fora da jornada, sem vaga), o evento volta ao lugar e a mensagem aparece. Atendimentos sobrepostos ficam lado a lado, cada profissional tem uma cor estável, feriados e bloqueios aparecem hachurados e, filtrando por profissional, a jornada dele e os horários livres (endpoint de disponibilidade) ficam destacados. O modal de marcação busca paciente por nome, CPF ou telefone e oferece os próximos horários livres de até 60 dias — inclusive no mês seguinte. A visão "por profissional" é um filtro: a visão em colunas por recurso do FullCalendar é paga e não é usada. A listagem devolve todo atendimento que **intercepta** a janela pedida (no máximo 62 dias), e a rota da agenda carrega a biblioteca sob demanda (code-split).
- **Pacotes de sessões com prévia e confirmação otimista.** Um pacote (ex.: 10 sessões, segundas e quartas às 09:00) é planejado por uma função pura sobre as mesmas regras da marcação avulsa: dias fechados, jornada, ausências, capacidade e horários passados são pulados e listados com o motivo, e o pacote avança até achar as N sessões (no máximo 6 meses). A recepção vê a prévia e confirma; a API refaz o plano sob o lock da agenda do profissional e, se algo mudou desde a prévia, recusa (409) em vez de marcar datas diferentes das mostradas. Cancelar ou mudar o horário "desta e das seguintes" vale para as sessões em aberto e é tudo ou nada.
- **Prontuário assinado é imutável — inclusive no banco.** Evolução é SOAP e pertence a um atendimento; paciente, profissional e data vêm do atendimento, e só o profissional dele escreve (autor sempre do token). Assinar grava um SHA-256 do conteúdo e trava o registro: a API responde 409 e um trigger do PostgreSQL recusa `UPDATE`/`DELETE` mesmo vindo de fora da API; correções são adendos append-only. A tela recalcula o hash e avisa se o conteúdo de um registro assinado não confere. Toda leitura e escrita vai para uma trilha de acesso append-only que o dono consulta (LGPD); a recepção não acessa o prontuário. Detalhes em [docs/permissoes.md](docs/permissoes.md).
- **IA como apoio, nunca como autora.** O assistente do editor SOAP corrige o texto, organiza em SOAP ou sugere o que falta, sempre como proposta exibida em diff palavra a palavra; nada é salvo sem o profissional aplicar. Nada vai ao provedor sem o dono da clínica ligar o assistente em Configurações (o aceite fica registrado com data e autor; clínica nova começa desligada) e nunca do prontuário de um paciente que pediu para ficar de fora (marcado na ficha dele). Antes de sair do servidor, nome do paciente, CPF, CNS, telefone, e-mail e data de nascimento viram marcadores. Falha temporária do provedor (queda, 5xx, tempo esgotado) responde 503 com "tente de novo"; chave recusada ou resposta inválida responde 502 pedindo para conferir a configuração, sem reenviar nem repetir o corpo do provedor. O provedor é um adaptador HTTP fino escolhido por `AI_PROVIDER` (Anthropic, OpenAI ou compatível, ou um `fake` local para desenvolvimento e testes), com timeout por tentativa e prazo total por chamada ao provedor, somando novas tentativas e esperas (`AI_TOTAL_TIMEOUT_MS`), retry com backoff em 429/5xx que respeita o `Retry-After` do provedor (espera curta é aguardada; espera longa responde 503 na hora, com o mesmo `Retry-After`), limite diário por clínica em pedidos e, se configurado, em gasto estimado (`AI_DAILY_COST_USD_PER_CLINIC`, embeddings remotos incluídos e conferido de novo antes de cada lote de 64 trechos, para um prontuário grande não passar do teto lote após lote; `GET /ai/usage` mostra o teto e o gasto das últimas 24 h) e registro de tokens, custo estimado, latência e resultado real de cada chamada (lote de vetores com quantidade ou tamanho errado conta como falha, com os tokens cobrados) — sem guardar o texto enviado.
- **Evidência só com fonte verificável.** O painel de embasamento transforma a pergunta (ou a evolução, já mascarada) em termos do PubMed, busca por relevância nas E-utilities do NCBI (gratuitas, sem dependência extra) e pede um resumo que só pode usar os artigos retornados. O servidor confere cada citação: PMID que não veio da busca é removido e ponto sem fonte é descartado, então a IA não consegue "inventar" referência. Cada ponto leva ao artigo no PubMed.
- **Conversa com o prontuário, não com a internet.** Cada evolução, avaliação, adendo e um resumo da agenda viram trechos com embedding em `patient_record_chunks` (pgvector, 256 dimensões), recalculados só quando o texto muda. Por padrão os embeddings são locais (feature hashing, nada sai do servidor); um modelo semântico OpenAI-compatível pode substituí-los recebendo texto mascarado. A pergunta busca os trechos mais próximos e os mais recentes, que vão ao modelo por ordem de relevância até o teto `AI_CHAT_CONTEXT_CHARS` (o que passa fica de fora e a resposta avisa); as mensagens anteriores da conversa vão dentro do mesmo bloco de dados, nunca como turnos que o modelo obedeça. A IA responde só com os trechos e o servidor mantém apenas citações `[n]` que apontam para trechos reais, com origem e data. Cada profissional tem sua conversa por paciente, restrita a quem o atende, e cada pergunta entra na trilha de acesso.
- **Painel do dia em poucas consultas agregadas.** `GET /dashboard` monta a agenda do dia (com nomes, via join), os totais por status, os próximos 7 dias, a taxa de faltas de 30 dias e as sessões realizadas nos últimos 14 dias sem evolução assinada (rascunho conta como pendente) — sem consulta por linha. O "dia" é o da clínica (`timeZone`), não o do servidor nem o UTC: às 21:00 em São Paulo ainda é hoje. O profissional vê só a própria agenda; a recepção não recebe a lista de evoluções pendentes. Cada pendência abre o prontuário já no editor daquele atendimento.
- **Agenda atrás de uma porta.** Marcar e remarcar (avulso ou pacote) avisam um `SchedulingPort` na mesma transação, depois das regras da clínica e sob o mesmo lock; cancelar avisa só depois do commit (um rollback nunca libera lá fora um horário que segue ocupado aqui) e, se o serviço estiver fora, uma varredura periódica refaz a liberação até ele confirmar; os feriados nacionais também vêm dele. Com `SCHEDULING_DRIVER=local` (padrão) a agenda é só este banco e nada muda. Com `agenda-api`, cada mudança é confirmada no serviço de agenda compartilhado (o mesmo usado por outros sistemas): o profissional vira um recurso lá, a reserva usa o id do atendimento como `Idempotency-Key` (retry após timeout não duplica), 409 do serviço vira 409 aqui e desfaz a transação, falha de rede vira 503 e o que já tinha sido reservado na mesma operação é liberado. Cancelamentos feitos no serviço chegam por webhook em `POST /integrations/agenda/webhook`, assinado com HMAC-SHA256 (`X-Agenda-Signature: t=…,v1=…`, janela de 5 min; `AGENDA_WEBHOOK_SECRET` obrigatório com esse driver), conferidos contra a clínica dona da reserva e aplicados uma única vez. Uma segunda varredura (`AGENDA_ORPHAN_SWEEP_INTERVAL_MS`, padrão 10 min) cancela lá as reservas futuras criadas por aqui (`external_ref` `controlador_agendas:appointment:<id>`) que nenhum atendimento guarda mais — rollback local cuja compensação também falhou, queda entre os dois commits —, com carência de 10 min por reserva. No CI, o job de e2e sobe o agenda-api real a partir do código-fonte e percorre agendar → conflito vindo de outro sistema → cancelar → limpeza de órfãs (`test/agenda-api-real.e2e-spec.ts`).
- **Notificações pelo notifica-api (opcional).** Com `NOTIFY_DRIVER=local` (padrão) a fila Bull manda os e-mails por SMTP daqui. Com `notifica-api` (+ `NOTIFICA_API_URL`, `NOTIFICA_API_KEY`), o job chama `POST /v1/messages` do serviço de notificações compartilhado com os templates `controlador_agendas_reminder`, `controlador_agendas_confirmation` e `controlador_agendas_cancellation` (variáveis `patient_name` e `appointment_at`, já formatada no fuso da clínica) e `dedupe_key`/`Idempotency-Key` `controlador_agendas:<tipo>:<atendimento>:<horário>`: retry do Bull ou job repetido não manda dois e-mails, e uma remarcação ganha lembrete próprio. Serviço fora, 429 ou 5xx → o Bull tenta de novo; chave, template ou dados recusados → o job é descartado e o erro vai ao log. Os templates são cadastrados uma vez com `PUT /v1/templates/<nome>` (corpos no passo "Register the controlador_agendas templates" do CI). No CI, o job de e2e sobe o notifica-api real a partir do código-fonte e confere lembrete único no Mailpit dele, confirmação/cancelamento e chave recusada sem retry (`test/notifica-api-real.e2e-spec.ts`).
- **Lembrete por varredura, não por job agendado.** A cada 5 min (`REMINDER_SWEEP_INTERVAL_MS`) a API procura consultas pendentes ou confirmadas que começam em até 24 h (e em pelo menos 2 h) e enfileira um e-mail por horário. Como lê a agenda na hora, consulta cancelada não gera lembrete e consulta remarcada gera um novo. Várias instâncias não duplicam o envio.
- **Excluir paciente não apaga prontuário.** Ele sai das listas e da busca, mas o prontuário e a trilha de acesso continuam legíveis e dá para restaurar em Pacientes → Mostrar excluídos. Com consulta marcada pela frente a exclusão é recusada (409), para o horário não ficar preso nem o paciente sem aviso.
- **Cancelamento sempre avisa, e diz qual consulta.** Pela agenda, pela API, num pacote (um aviso só, com o número de sessões) ou pelo serviço de agenda compartilhado, o paciente recebe a data e a hora no fuso da clínica. Cancelar algo que já passou não gera aviso.
- **Recibo da sessão em PDF.** `GET /clinics/:clinicId/appointments/:id/receipt` sai para sessão realizada, com valor e paciente (senão, 422 com o motivo), com o valor por extenso e a data no fuso da clínica; o número vem do atendimento, então emitir de novo dá o mesmo número. Com `PDF_DRIVER=local` (padrão) o PDF é gerado aqui (pdfkit). Com `doc-forge` (+ `DOC_FORGE_URL` e `DOC_FORGE_KEY`, chave com `renders:write` e `files:read`) o HTML vai para o serviço de documentos compartilhado; fora do ar, lento ou recusando, o recibo sai daqui e o motivo vai ao log. O doc-forge guarda o arquivo pelo prazo de retenção dele (`FILE_RETENTION_DAYS`): como o recibo traz nome e CPF, use um prazo curto e `https` se ele não estiver na mesma rede interna. No CI, o job de e2e gera o recibo no doc-forge real (`test/doc-forge-real.e2e-spec.ts`).
- **Notificação não derruba a operação.** Falha ao enfileirar e-mail é registrada, e a mudança de status continua valendo.

## Rodar localmente

Pré-requisitos: **Node 22.12+** (de preferência o 24) e **Docker** (no Windows, Docker Desktop com o backend WSL2). Um comando sobe o banco, aplica as migrations, cria os dados de demonstração e inicia a API e a web:

```powershell
# Windows (PowerShell, na pasta do projeto)
powershell -ExecutionPolicy Bypass -File .\dev.ps1
```

Funciona no Windows PowerShell 5.1 (o que vem no Windows 10/11) e no PowerShell 7.x — o CI roda o script e os testes dele nas duas versões num Windows de verdade (workflow `dev.ps1 no Windows`). `.\dev.ps1 Help` lista os comandos; sem o Docker Desktop instalado ou aberto, o script para com uma mensagem dizendo o que fazer. Nos exemplos com `curl`, use `curl.exe` no PowerShell: lá `curl` é apelido do `Invoke-WebRequest` e aceita outros parâmetros.

```bash
# WSL ou Linux
./dev.sh
```

Ao terminar, o script mostra os endereços:

| O quê   | Onde                                                                                         |
| ------- | -------------------------------------------------------------------------------------------- |
| Web     | <http://localhost:8041>                                                                      |
| API     | <http://localhost:8040> (Swagger em `/docs`)                                                 |
| E-mails | <http://localhost:8065> (Mailpit)                                                            |
| Login   | **`Matheus`** / **`123`** (ou `dona@controlador-agendas.local` / `controlador-agendas-demo`) |

Outros comandos: `./dev.sh status` (containers e se a API e a web respondem), `./dev.sh down` (para o Docker; o banco é mantido), `./dev.sh logs [api|postgres|redis|mailpit]` e `./dev.sh reset` (apaga o banco e recria os dados de demonstração; pede confirmação). No Windows: `.\dev.ps1 -Acao Status`, `-Acao Down`, `-Acao Logs [-Servico api]` e `-Acao Reset [-Sim]`. No WSL, mantenha o projeto dentro do Linux (ex.: `~/projetos`), não em `/mnt/c` — o script avisa, porque npm e Docker ficam bem mais lentos lá.

Cada projeto do portfólio tem portas próprias, para rodarem juntos na mesma máquina: Super Gestão 8010 (e-mails 8035), Meus Gastos 8020 (8045), Torque 8030 (8055) e controlador_agendas 8040/8041 (8065; PostgreSQL 5440 e Redis 6380, presos a `127.0.0.1`). Para mudar, edite `PORT`, `WEB_PORT`, `MAILPIT_PORT`, `DATABASE_PORT`, `REDIS_PORT` ou `MAIL_PORT` no `.env` — o `docker-compose.yml` lê as mesmas variáveis — e os scripts avisam, antes de subir qualquer coisa, se uma porta já estiver em uso.

**Login: `Matheus` / `123`** — usuário de desenvolvimento, dono da clínica de demonstração, criado pelo seed só com `NODE_ENV=development` ou `DEV_SEED_USER=true` (nunca em produção). A tela de login aceita usuário ou e-mail. Ctrl+C encerra a API e a web; `./dev.sh down` para a infraestrutura.

### Validar no seu PC

Um comando percorre o sistema num Chromium de verdade, com os mesmos fluxos de navegador do CI, e guarda os prints e o relatório:

```powershell
.\dev.ps1 Validate         # Windows (PowerShell 5.1 ou 7)
.\dev.ps1 Validate Video   # grava um vídeo por fluxo, para assistir depois
```

```bash
./dev.sh validate          # WSL ou Linux
./dev.sh validate video
```

O modo `video` roda os mesmos fluxos mais devagar, com uma pausa em cada tela importante, sem abrir janela nem usar o mouse, e deixa em `validacao/<data>/videos/index.html` os vídeos em ordem. Ele não tira prints nem confere acessibilidade; isso fica para a validação normal.

Se a API e a web já estiverem no ar, ele usa as duas; se não, sobe tudo (como o `./dev.sh`) e encerra a API e a web no fim. Na primeira vez baixa o Chromium do Playwright (~150 MB); depois a validação leva cerca de um minuto, mais o tempo de subir. No WSL, se o Chromium reclamar de biblioteca do sistema: `cd web && sudo npx playwright install-deps chromium`, uma vez.

São 18 fluxos: login (senha errada e certa, redirecionamento de visitante), todas as telas com **Matheus / 123** no desktop e no celular sem rolagem lateral, cadastro e busca de paciente, agenda no fuso da clínica, horário com mais consultas do que cabem lado a lado, evolução escrita e assinada pelo profissional, recepção sem acesso às pendências clínicas nem ao faturamento, acesso da recepção criado e removido pelo dono em Configurações, com a pessoa trocando a senha provisória no primeiro acesso, valor do tipo de atendimento preenchido ao agendar, dia fechado bloqueando a agenda, ausência de um profissional avisando das consultas já marcadas, relatório financeiro baixado em PDF e Excel e a API com e sem token, e a clínica encerrada pelo dono em Configurações (nome e senha), com o aviso para a equipe e a reabertura. Ao final:

```text
Validação: 18/18 fluxos ok
Relatório: validacao/2026-12-17_2105/relatorio/index.html
Prints:    validacao/2026-12-17_2105/screenshots
```

| Em `validacao/<data>/` | O que é                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `relatorio/index.html` | relatório do Playwright: cada fluxo, passo a passo, com tempo e erro; abra no navegador                |
| `screenshots/`         | um print por tela (`desktop-painel.png`, `celular-agenda.png`, `prontuario-assinado.png`, …)           |
| `falhas/`              | só quando algo falha: print do momento e o trace (`npx playwright show-trace <arquivo>.zip` em `web/`) |
| `resultado.json`       | o mesmo resultado em JSON                                                                              |

O código de saída é 0 quando tudo passou; se não, cada fluxo com problema aparece como `FALHOU`. A validação cria pacientes e atendimentos fictícios a cada execução e pode rodar várias vezes no mesmo banco; `./dev.sh reset` volta ao zero.

### Passo a passo (sem os scripts)

Pré-requisitos: Node 22.12+ (24.9+ para rodar os testes da API, porque o Jest só carrega módulos ESM a partir dele) e Docker (ou PostgreSQL 16, Redis e um SMTP locais).

```bash
# Infraestrutura: PostgreSQL 16 + pgvector, Redis e Mailpit
docker compose up -d

# API
cp .env.example .env          # valores já batem com o docker-compose.yml
npm ci
npm run migration:run         # aplica as migrations
npm run db:seed               # clínica fictícia de demonstração (idempotente)
npm run start:dev             # http://localhost:8040

# Web
cd web
cp .env.example .env.local    # VITE_API_URL=http://localhost:8040
npm ci
npm run dev -- --port 8041     # http://localhost:8041 (liberado em CORS_ORIGINS)
```

Login de demonstração: `dona@controlador-agendas.local` / `controlador-agendas-demo` (também `recepcao@`, `rafael@` e `lia@controlador-agendas.local`, mesma senha). Os e-mails enviados pela API aparecem no Mailpit em http://localhost:8065. Todos os dados do seed são fictícios. Com `NODE_ENV=production` o seed não cria nada (nem a clínica demo, nem o usuário dev). O login aceita `LOGIN_RATE_LIMIT` tentativas por minuto para o mesmo IP + usuário (padrão 10; depois, 429).

| Comando                                                   | O que faz                                                                   |
| --------------------------------------------------------- | --------------------------------------------------------------------------- |
| `npm run migration:generate src/database/migrations/Nome` | Gera migration a partir das entidades                                       |
| `npm run migration:run` / `migration:revert`              | Aplica / desfaz a última migration                                          |
| `npm run migration:check`                                 | Falha se houver mudança de entidade sem migration                           |
| `npm run db:seed`                                         | Cria a clínica de demonstração (e o usuário Matheus / 123 fora de produção) |

## Qualidade

```bash
npm run lint        # ESLint sem warnings
npm run typecheck   # tsc
npm test            # testes unitários (Jest)
npm run test:e2e    # e2e em PostgreSQL real (banco controlador_agendas_test, recriado a cada suíte)
cd web && npm run lint && npm test && npm run build
cd web && npm run test:e2e   # Playwright: API compilada + build da web, banco migrado e com seed
```

O CI roda os mesmos comandos em todo push e pull request, em quatro jobs: API (lint, tipos, unitários, build), e2e da API (PostgreSQL com pgvector e Redis como serviços; isolamento entre clínicas, regras de agenda, prontuário e entidades × migrations), web (oxlint, Vitest com axe, build) e navegador. O job de navegador migra e popula um banco novo, sobe a API e o build de produção da web e roda o Playwright nos fluxos principais: login (inclusive senha errada), redirecionamento de quem não está logado, cadastro e busca de paciente, profissional escrevendo e assinando uma evolução pendente a partir do painel, a recepção sem acesso às pendências clínicas nem ao faturamento, o relatório financeiro em PDF e Excel e a API com e sem token. Outro job sobe tudo com o `./dev.sh` e roda o `validate` pelos dois scripts. Em falha, o relatório e o trace ficam como artefato.

## Principais rotas da API

O contrato completo está em OpenAPI 3: com a API rodando, a Swagger UI fica em [`/docs`](http://localhost:8040/docs) e o JSON em `/docs/openapi.json` (YAML em `/docs/openapi.yaml`). O documento é gerado do próprio código — schemas dos DTOs e das validações pelo plugin do `@nestjs/swagger`, e segurança (`bearer`), respostas 401/403 e papéis exigidos (`x-roles`) lidos dos mesmos guards e do `@Roles` que o Nest aplica —, então rota nova já aparece documentada. Um teste e2e garante que rotas registradas × `paths` batem, que só login, cadastro e `/` são públicos e que toda rota marcada como protegida responde 401 sem token. Fica ligada fora de produção; em produção só com `API_DOCS_ENABLED=true`.

Listas não devolvem o histórico inteiro: pacientes e profissionais vêm em páginas (`?limit=` 1–100, padrão 50, e `?offset=`) com o total no cabeçalho `X-Total-Count` — o corpo continua sendo um array. A busca de pacientes (`/patients/search?q=`) procura no nome completo, CPF e telefone (também só pelos dígitos) e devolve até 20. Agendamentos sempre cobrem uma janela: a pedida em `startDate`/`endDate` (até 62 dias) ou, sem ela, 30 dias antes e depois de agora.

| Método              | Rota                                                                                                                    | Descrição                                                                                                                                                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST                | `/auth/register`, `/auth/login`                                                                                         | Cadastro e login (retorna `access_token`)                                                                                                                                                                                                                      |
| GET                 | `/auth/profile`                                                                                                         | Usuário autenticado                                                                                                                                                                                                                                            |
| POST                | `/auth/password`                                                                                                        | Troca a própria senha (`currentPassword` e `newPassword`, no mínimo 8 caracteres) e encerra as outras sessões; devolve o novo `access_token`. Com senha provisória, o resto da API responde 403 `password_change_required`                                     |
| POST/GET/PUT        | `/clinics`, `/clinics/:id`                                                                                              | Clínicas do dono                                                                                                                                                                                                                                               |
| POST/GET            | `/clinics/:id/close`, `/clinics/:id/reopen`, `/clinics/closed`                                                          | Encerrar (nome + senha do dono; 409 com consultas marcadas) e reabrir em até 30 dias; avisos para quem ficou sem clínica                                                                                                                                       |
| CRUD                | `/clinics/:clinicId/patients`                                                                                           | Pacientes (`/search` para busca)                                                                                                                                                                                                                               |
| CRUD                | `/clinics/:clinicId/professionals`                                                                                      | Profissionais                                                                                                                                                                                                                                                  |
| CRUD                | `/clinics/:clinicId/appointments`                                                                                       | Agenda; listagem por janela `startDate`/`endDate` (ISO com fuso, até 62 dias, devolve o que intercepta a janela); `PUT /:id/status` muda status (quem mudou fica no histórico); `POST /:id/undo-outcome` desfaz realizado/falta até 15 min depois de marcar; com `appointmentTypeId` o término é calculado. Dia fechado, fora da jornada ou ausência → 422; sem vaga → 409 |
| GET                 | `/clinics/:clinicId/availability?professionalId=…&from=AAAA-MM-DD&days=…&appointmentTypeId=…`                           | Próximos horários livres (até 60 dias) com `remaining` por horário; pula feriados, bloqueios, ausências e horários lotados                                                                                                                                     |
| POST                | `/clinics/:clinicId/appointment-series/preview`, `/appointment-series`                                                  | Prévia e marcação de pacote (`weekdays`, `startTime`, `sessions`, `expectedStarts` da prévia); `POST /:id/cancel` e `/:id/reschedule` alteram a sessão indicada e as seguintes                                                                                 |
| POST/GET/PUT/DELETE | `/clinics/:clinicId/evolutions`, `/clinics/:clinicId/assessments`                                                       | Prontuário: rascunho do autor; `POST /:id/sign` assina (imutável), `POST /:id/addenda` acrescenta adendo                                                                                                                                                       |
| GET                 | `/clinics/:clinicId/patients/:patientId/record`                                                                         | Prontuário completo com adendos e checagem de integridade; `/access-log` (dono) mostra quem acessou                                                                                                                                                            |
| GET/POST            | `/clinics/:clinicId/patients/:patientId/chat`                                                                           | Conversa do profissional sobre o paciente, com citações do prontuário                                                                                                                                                                                          |
| POST                | `/clinics/:clinicId/ai/evidence`                                                                                        | Busca no PubMed + resumo que cita só os PMIDs retornados                                                                                                                                                                                                       |
| POST                | `/clinics/:clinicId/ai/record-assist`                                                                                   | Assistente do prontuário (`correct`, `soap`, `suggest`); `GET /ai/usage` (dono) mostra uso e custo, `GET /ai/status` diz se a IA está ativa (instalação com provedor e aceite do dono)                                                                                                                    |
| GET/POST/DELETE     | `/clinics/:clinicId/receptionists`                                                                                      | Acessos da recepção (só o dono); a senha temporária aparece uma única vez                                                                                                                                                                                      |
| POST                | `/clinics/:clinicId/receptionists/:id/password`, `/clinics/:clinicId/professionals/:id/password`                        | Gera nova senha para quem perdeu a dela (só o dono)                                                                                                                                                                                                            |
| GET/POST/PUT        | `/clinics/:clinicId/appointment-types`                                                                                  | Tipos de atendimento com duração e valor padrão (escrita: dono e recepção; desativar em vez de apagar)                                                                                                                                                         |
| GET/POST/DELETE     | `/clinics/:clinicId/professionals/:id/time-off`                                                                         | Férias e ausências; o POST informa quantos atendimentos ativos caem no período                                                                                                                                                                                 |
| GET                 | `/clinics/:clinicId/holidays?from=AAAA-MM-DD&to=AAAA-MM-DD`                                                             | Feriados e bloqueios dia a dia com `closed` (até 400 dias por consulta)                                                                                                                                                                                        |
| CRUD                | `/clinics/:clinicId/holidays/custom`                                                                                    | Feriados estaduais/municipais e bloqueios da clínica (escrita: dono e recepção)                                                                                                                                                                                |
| CRUD                | `/clinics/:clinicId/evolutions`                                                                                         | Evoluções; filtros por paciente e por atendimento                                                                                                                                                                                                              |
| GET                 | `/clinics/:clinicId/reports/{appointments,financial,professionals}/{excel,pdf}?startDate=AAAA-MM-DD&endDate=AAAA-MM-DD` | Relatórios (período de até 366 dias, datas inclusivas; 400 se inválido)                                                                                                                                                                                        |
| GET                 | `/clinics/:clinicId/dashboard?date=AAAA-MM-DD`                                                                          | Resumo do dia no fuso da clínica (padrão: hoje); profissional vê só a própria agenda                                                                                                                                                                           |

## Licença

Código de uso pessoal e de portfólio; todos os direitos reservados.
