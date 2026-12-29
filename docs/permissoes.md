# Papéis e permissões

As permissões são aplicadas por guards nas rotas (`ClinicMembershipGuard`, `RolesGuard` com `@Roles` e os guards da própria agenda) e cobertas pelos testes e2e em `test/`. O isolamento entre clínicas é garantido em duas camadas: `ClinicMembershipGuard` nas rotas `/clinics/:clinicId/...` e filtro por `clinicId` em todas as consultas dos serviços.

| Papel          | Pode                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin`        | Tudo (operação da plataforma)                                                                                                                                                                                                                                                                                                                                                                                    |
| `clinic_owner` | Criar clínica; ler/alterar só a clínica de que é dono (excluir, só quem a abriu); gerenciar profissionais, acessos da recepção, pacientes e agenda da própria clínica; ler o prontuário e a trilha de acesso (escreve só se também tiver perfil de profissional)                                                                                                                                                 |
| `professional` | Ler a clínica, pacientes e agenda da clínica; cadastrar e atualizar pacientes (excluir é do dono e da recepção); marcar, alterar e cancelar só os próprios atendimentos, avulsos ou em pacote (`OwnAppointmentGuard` e `OwnSeriesGuard`); ler o prontuário dos pacientes da clínica; escrever evoluções dos **próprios** atendimentos e avaliações, editar e assinar só os próprios rascunhos, registrar adendos |
| `receptionist` | Ler a clínica e os profissionais; gerenciar pacientes e agenda; **não** acessa o prontuário (evoluções, avaliações, adendos)                                                                                                                                                                                                                                                                                     |
| `patient`      | Papel de quem só se cadastrou: não acessa dado de nenhuma clínica; pode abrir a própria                                                                                                                                                                                                                                                                                                                          |

## Como o papel é atribuído

1. `POST /auth/register` sempre cria `patient` — o corpo da requisição não aceita `role` (o `ValidationPipe` recusa campos extras com 400).
2. Quem cria uma clínica (`POST /clinics`) passa a ser `clinic_owner` dela.
3. Profissional ou recepção cadastrado pelo dono recebe uma conta vinculada à clínica, com senha nova, entregue pessoalmente. Isso vale também quando o e-mail já tem conta: ninguém confirma o e-mail ao se cadastrar, então a conta pode ser de outra pessoa ou ter uma senha que outra clínica conhece. As sessões abertas com a senha anterior caem. Só quem já é da equipe continua com a senha que tem (o dono que também atende, a recepcionista que vira profissional).
4. O dono gera nova senha em Profissionais e em Configurações; a própria senha dele não muda por aí. A senha que ele entrega é provisória: só abre `GET /auth/profile` e `POST /auth/password` (`JwtAuthGuard` com `@AllowTemporaryPassword()`), e o resto responde 403 `password_change_required` até a pessoa criar a dela. Assim a senha que o dono conhece não abre prontuário nenhum. Se ele mesmo fizer o primeiro acesso no lugar da pessoa, ela percebe, porque a senha entregue deixa de funcionar.
5. Quem sai da equipe perde o vínculo e volta a ser `patient`, e as sessões abertas perdem o acesso na requisição seguinte.
6. Paciente não tem login: o e-mail do cadastro serve para avisos e lembretes, pode se repetir (mãe e filho) e não interfere na conta de quem trabalha em outra clínica.

7. Encerrar a clínica (`POST /clinics/:id/close` com o nome da clínica e a senha; em Configurações › Encerrar clínica; só quem a abriu, e só sem consultas marcadas pela frente) tira o acesso de toda a equipe na hora, para os lembretes e libera o dono para abrir outra. Os prontuários continuam guardados no banco. Em até 30 dias o dono reabre (`POST /clinics/:id/reopen`) e a equipe volta com o mesmo papel, menos quem outra clínica contratou ou quem abriu a própria clínica nesse meio-tempo; `GET /clinics/closed` explica a quem ficou sem clínica o que aconteceu.

## Restrição por papel numa rota

Para regras simples de papel, sem condição sobre o registro, use `@Roles(...)` com o `RolesGuard` depois do `ClinicMembershipGuard`. Rotas sem `@Roles` continuam abertas a todo membro da clínica; `admin` sempre passa.

```ts
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
export class HolidaysController {
  @Post('custom')
  @Roles(UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST)
  create() {}
}
```

Exemplo em uso: o calendário de feriados (`GET /clinics/:clinicId/holidays`) é visível a todo membro, mas só dono e recepção cadastram feriados locais e bloqueios. Na tela Configurações a recepção vê só os tipos de atendimento e os dias fechados; os dados da clínica e os acessos são do dono.

## Agenda e disponibilidade

| Ação                                                         | Quem pode                                                                                           |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Buscar horários livres, ver tipos de atendimento e ausências | Todo membro da clínica                                                                              |
| Criar ou editar tipos de atendimento                         | Dono e recepção (`@Roles`)                                                                          |
| Baixar o recibo de uma sessão realizada                      | Dono e recepção (`@Roles`)                                                                          |
| Registrar ou remover ausência de um profissional             | Dono, recepção e o **próprio** profissional (regra no `TimeOffService`, porque depende do registro) |

## Prontuário

- Quem escreve é sempre o usuário do token: o profissional vinculado a ele na clínica. Paciente, profissional e data da evolução vêm do atendimento, nunca do corpo.
- Rascunho: só o autor edita, assina ou descarta. Assinado: imutável — a API responde 409 e um trigger no PostgreSQL recusa `UPDATE`/`DELETE` mesmo fora da API. Correção é por adendo (qualquer profissional da clínica, com autoria registrada).
- Toda leitura e escrita entra em `clinical_access_logs` (append-only, também protegido por trigger); o dono vê a trilha em `GET /clinics/:clinicId/patients/:patientId/record/access-log`.
