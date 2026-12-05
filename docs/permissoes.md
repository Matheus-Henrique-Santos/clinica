# Papéis e permissões

As permissões são definidas em `src/modules/auth/casl/abilities.factory.ts` (CASL, `MongoAbility`) e cobertas por `abilities.factory.spec.ts`. O isolamento entre clínicas é garantido em duas camadas: `ClinicMembershipGuard` nas rotas `/clinics/:clinicId/...` e filtro por `clinicId` em todas as consultas dos serviços.

| Papel | Pode |
| --- | --- |
| `admin` | Tudo (operação da plataforma) |
| `clinic_owner` | Criar clínica; ler/alterar/excluir só a clínica de que é dono; gerenciar profissionais, pacientes e agenda da própria clínica; ler o prontuário assinado e a trilha de acesso |
| `professional` | Ler a clínica, pacientes e agenda da clínica; alterar só os próprios agendamentos e o próprio cadastro; escrever e assinar avaliações e evoluções dos próprios atendimentos; ler o prontuário assinado da clínica |
| `receptionist` | Ler a clínica e os profissionais; gerenciar pacientes e agenda; **não** acessa evoluções (prontuário) |
| `patient` | Ler e alterar o próprio cadastro; ler os próprios agendamentos (o prontuário não é exposto ao paciente pela API) |

## Como o papel é atribuído

1. `POST /auth/register` sempre cria `patient` — o corpo da requisição não aceita `role` (o `ValidationPipe` recusa campos extras com 400).
2. Quem cria uma clínica (`POST /clinics`) passa a ser `clinic_owner` dela.
3. Profissionais e pacientes cadastrados pela clínica recebem conta vinculada àquela clínica.

## Usando em um controller

```ts
@UseGuards(JwtAuthGuard, CaslGuard)
@CheckAbility({
  action: 'update',
  subject: 'Clinic',
  getSubject: (req) => subject('Clinic', { ownerUserId: req.user?.id }),
})
```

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

Exemplo em uso: o calendário de feriados (`GET /clinics/:clinicId/holidays`) é visível a todo membro, mas só dono e recepção cadastram feriados locais e bloqueios.

## Agenda e disponibilidade

| Ação | Quem pode |
| --- | --- |
| Buscar horários livres, ver tipos de atendimento e ausências | Todo membro da clínica |
| Criar ou editar tipos de atendimento | Dono e recepção (`@Roles`) |
| Registrar ou remover ausência de um profissional | Dono, recepção e o **próprio** profissional (regra no `TimeOffService`, porque depende do registro) |

## Prontuário (avaliações e evoluções)

O prontuário é dado sensível de saúde (LGPD, art. 11). As rotas exigem `clinic_owner` ou `professional` (`@Roles`); as regras que dependem do registro ficam em `src/modules/clinical-records/domain/signature.ts`.

| Ação | Quem pode |
| --- | --- |
| Criar avaliação ou evolução | Usuário com cadastro de profissional na clínica; a evolução só para **os próprios** atendimentos (paciente, profissional e data vêm do agendamento, nunca do corpo) |
| Ver um rascunho | Só o autor |
| Editar, assinar ou descartar | Só o autor, e só enquanto é rascunho |
| Ver registro assinado | Dono e profissionais da clínica |
| Registrar adendo | Qualquer profissional da clínica, só em registro assinado |
| Ver a trilha de acesso do paciente | Só o dono |

Depois de assinado, o registro não muda: o serviço recusa (409) e, como segunda barreira, um trigger no Postgres rejeita `UPDATE`/`DELETE` de linha assinada. Adendos e a trilha de acesso são *append-only* do mesmo jeito. Na assinatura é gravado um SHA-256 do conteúdo; cada leitura recalcula e devolve `integrity: verified | mismatch`.

Outras regras do prontuário:

- Profissional **removido** da clínica (cadastro inativo) perde o acesso de leitura e escrita, mesmo que a conta de usuário continue ativa.
- Evoluções anteriores à assinatura eletrônica foram importadas como **registro anterior** (`legacy`): todos os profissionais as leem, ninguém as edita (o trigger também as congela) e elas recebem adendos; a API devolve `integrity: legacy`, nunca "assinado".
- Listagens sem filtro de paciente gravam uma linha na trilha de **cada** paciente listado.
- `admin` (operação da plataforma) ainda passa pelos guards de papel; um acesso de emergência registrado fica como pendência.
