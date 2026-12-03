# 🔐 CASL - Guia de Uso

## Como Usar

### 1. Import no Controller

```typescript
import { CheckAbility } from '../auth/casl/check-ability.decorator';
import { CaslGuard } from '../auth/casl/casl.guard';
import { Clinic } from './entities/clinic.entity';

@Controller('clinics')
@UseGuards(JwtAuthGuard, CaslGuard)
export class ClinicsController {
  // ...
}
```

### 2. Proteger Endpoint

```typescript
@Post()
@CheckAbility({ action: 'create', subject: 'Clinic' })
async create(@Body() dto: CreateClinicDto) {
  // Apenas clinic_owner e admin podem criar
}

@Put(':id')
@CheckAbility({
  action: 'update',
  subject: Clinic,
  getSubject: (request) => ({
    ownerUserId: request.user.id,
    id: request.params.id,
  }),
})
async update(
  @Param('id') id: string,
  @Body() dto: UpdateClinicDto,
) {
  // Apenas o dono pode atualizar
}
```

### 3. Permissões por Role

#### Admin (role: 'admin')
- `manage` all (tudo)

#### Clinic Owner (role: 'clinic_owner')
- `create` Clinic
- `read, update, delete` Clinic (próprias)
- `manage` Professional (da sua clínica)
- `manage` Patient (da sua clínica)
- `manage` Appointment (da sua clínica)

#### Professional (role: 'professional')
- `read` Clinic (da sua clínica)
- `read, update` Professional (próprio)
- `read` Patient (da sua clínica)
- `read, update` Appointment (seus agendamentos)

#### Receptionist (role: 'receptionist')
- `read` Clinic (da sua clínica)
- `manage` Patient (da sua clínica)
- `manage` Appointment (da sua clínica)
- `read` Professional (da sua clínica)

#### Patient (role: 'patient')
- `read, update` Patient (próprio)
- `read` Appointment (seus agendamentos)
- `read` Clinic (da sua clínica)

---

## Próximas Implementações

Os Guards estão prontos. A integração com Controllers será feita conforme necessário.

**Atualmente Implementado:**
- ✅ AbilitiesFactory
- ✅ CaslGuard
- ✅ CheckAbility decorator

**Pronto para usar em qualquer controller que precisar.**
