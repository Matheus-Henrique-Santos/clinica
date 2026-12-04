# Papéis e permissões

As permissões são definidas em `src/modules/auth/casl/abilities.factory.ts` (CASL, `MongoAbility`) e cobertas por `abilities.factory.spec.ts`. O isolamento entre clínicas é garantido em duas camadas: `ClinicMembershipGuard` nas rotas `/clinics/:clinicId/...` e filtro por `clinicId` em todas as consultas dos serviços.

| Papel | Pode |
| --- | --- |
| `admin` | Tudo (operação da plataforma) |
| `clinic_owner` | Criar clínica; ler/alterar/excluir só a clínica de que é dono; gerenciar profissionais, pacientes e agenda da própria clínica |
| `professional` | Ler a clínica, pacientes e agenda da clínica; alterar só os próprios agendamentos e o próprio cadastro; ler evoluções da clínica |
| `receptionist` | Ler a clínica e os profissionais; gerenciar pacientes e agenda; **não** acessa evoluções (prontuário) |
| `patient` | Ler e alterar o próprio cadastro; ler os próprios agendamentos e evoluções |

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
