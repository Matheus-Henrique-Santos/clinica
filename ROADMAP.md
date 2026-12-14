# Roadmap — controlador_agendas

Base existente: API NestJS (auth JWT, clínicas, profissionais, pacientes, agenda com conflito de horário, evoluções, lembretes em fila, relatórios Excel/PDF) e web React com as telas principais.

- [x] **C1 — Fundação de qualidade:** cadastro sem escolha de papel, CASL funcionando para todos os papéis, `request.user` tipado, ESLint zerado, testes unitários reais e CI (API + web).
- [x] **C2 — Ambiente, migrations e isolamento:** configuração validada no boot, migrations versionadas (sem `synchronize`), Docker Compose (Postgres 16 + pgvector, Redis, Mailpit), dados fictícios e testes e2e de isolamento entre clínicas.
- [x] **C3 — Design system:** tokens de cor (teal + coral), cantos arredondados, tipografia, modo escuro, componentes (botão, card, modal, drawer, toast, inputs, badge, estados vazios) e layout com barra lateral, com testes de acessibilidade.
- [x] **C4 — Feriados brasileiros:** nacionais fixos e móveis (Carnaval, Sexta-feira Santa, Corpus Christi) calculados a partir da Páscoa, feriados estaduais/municipais e bloqueios da clínica.
- [x] **C5 — Disponibilidade:** jornada por profissional, férias e exceções, capacidade simultânea (atendimentos sobrepostos até N pacientes), duração por tipo de atendimento e busca dos próximos horários livres.
- [x] **C6 — Agenda interativa:** visões dia/semana/mês e por profissional, arrastar e soltar, sobreposição lado a lado, feriados e horários livres em destaque, marcação rápida em modal.
- [x] **C7 — Pacotes e recorrência:** séries de sessões (ex.: 10 sessões, 2x por semana) pulando feriados e horários lotados, com prévia; remarcar ou cancelar uma ou todas.
- [x] **C8 — Prontuário:** anamnese/avaliação e evolução no formato SOAP ligada ao atendimento; assinatura torna o registro imutável (correção por adendo); trilha de acesso (LGPD).
- [x] **C9 — Assistente de texto clínico:** integração com provedor de IA por API para corrigir e reescrever evoluções em formato técnico, sempre com comparação e aceite do profissional; dados identificáveis não saem do sistema.
- [x] **C10 — Embasamento:** busca de artigos no PubMed com citação apenas de referências reais (PMID).
- [x] **C11 — Conversa sobre o paciente:** perguntas sobre o histórico do paciente respondidas a partir das evoluções e da agenda (busca vetorial com pgvector), com citação da origem e histórico salvo.
- [x] **Extra — Documentação da API:** OpenAPI 3 gerado dos controllers e DTOs, com segurança e papéis lidos dos guards; Swagger UI em `/docs` e teste que confere rotas × documento.
- [x] **C12 — Painel e acabamento:** painel do dia (agenda no fuso da clínica, indicadores, próximos 7 dias, faltas e evoluções pendentes), testes de navegador com Playwright nos fluxos principais e documentação final com capturas de tela.
