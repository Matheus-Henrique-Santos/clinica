# 🧪 Guia de Teste Rápido - ZenFisio

## ⚡ Setup (5 minutos)

### 1. Criar Banco
```bash
sudo -u postgres psql

postgres=# CREATE USER clinica_user WITH PASSWORD 'clinica_password';
postgres=# CREATE DATABASE clinica_db OWNER clinica_user;
postgres=# GRANT ALL PRIVILEGES ON DATABASE clinica_db TO clinica_user;
postgres=# \q
```

### 2. Rodar Servidor
```bash
npm run start:dev
```

Esperar mensagem:
```
🚀 Server running on http://localhost:3000
```

---

## 🔐 1. Auth Flow

### Registrar Usuário
```bash
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@zenfisio.com",
    "password": "senha123",
    "firstName": "Admin",
    "lastName": "Sistema"
  }'
```

**Resposta esperada:**
```json
{
  "user": {
    "id": "uuid-admin",
    "email": "admin@zenfisio.com",
    "firstName": "Admin",
    "lastName": "Sistema",
    "role": "patient"
  },
  "access_token": "eyJhbGc..."
}
```

### Login
```bash
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@zenfisio.com",
    "password": "senha123"
  }'
```

**Copiar o token:**
```bash
export TOKEN="eyJhbGc..." # Copiar do access_token acima
```

### Verificar Perfil
```bash
curl -X GET http://localhost:3000/auth/profile \
  -H "Authorization: Bearer $TOKEN"
```

---

## 🏥 2. Clinics Flow

### Criar Clínica
```bash
curl -X POST http://localhost:3000/clinics \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Clínica ZenFisio",
    "description": "Clínica de fisioterapia moderna",
    "email": "clinica@zenfisio.com",
    "phone": "11-3333-3333",
    "address": "Rua Exemplo, 123",
    "numberOfRooms": 3,
    "numberOfProfessionals": 5,
    "numberOfPatients": 100
  }'
```

**Copiar o clinicId:**
```bash
export CLINIC_ID="uuid-retornado" # Exemplo: "550e8400-e29b-41d4-a716-446655440000"
```

### Listar Clínicas
```bash
curl -X GET http://localhost:3000/clinics \
  -H "Authorization: Bearer $TOKEN"
```

### Ver Estatísticas
```bash
curl -X GET http://localhost:3000/clinics/$CLINIC_ID/stats \
  -H "Authorization: Bearer $TOKEN"
```

### Atualizar Clínica
```bash
curl -X PUT http://localhost:3000/clinics/$CLINIC_ID \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Clínica ZenFisio - Atualizada",
    "numberOfRooms": 5
  }'
```

---

## 👨‍⚕️ 3. Professionals Flow

### Registrar Profissional (novo usuário)
```bash
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "joao.fisio@zenfisio.com",
    "password": "senha123",
    "firstName": "João",
    "lastName": "Fisioterapeuta",
    "role": "professional"
  }'
```

**Copiar o userId:**
```bash
export PROF_USER_ID="uuid-joao"
```

### Adicionar Profissional à Clínica
```bash
curl -X POST http://localhost:3000/clinics/$CLINIC_ID/professionals \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "'$PROF_USER_ID'",
    "specialty": "Fisioterapia",
    "licenseNumber": "CREFITO-1234567",
    "crp": "CRP-12345",
    "phone": "11-99999-8888",
    "workDays": ["monday", "tuesday", "wednesday", "thursday", "friday"],
    "workStartTime": "08:00",
    "workEndTime": "18:00"
  }'
```

**Copiar o professionalId:**
```bash
export PROF_ID="uuid-profissional"
```

### Listar Profissionais
```bash
curl -X GET http://localhost:3000/clinics/$CLINIC_ID/professionals \
  -H "Authorization: Bearer $TOKEN"
```

### Atualizar Profissional
```bash
curl -X PUT http://localhost:3000/clinics/$CLINIC_ID/professionals/$PROF_ID \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "workEndTime": "19:00"
  }'
```

---

## 👥 4. Patients Flow

### Registrar Paciente (novo usuário)
```bash
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "maria.silva@email.com",
    "password": "senha123",
    "firstName": "Maria",
    "lastName": "Silva",
    "role": "patient"
  }'
```

**Copiar o userId:**
```bash
export PATIENT_USER_ID="uuid-maria"
```

### Adicionar Paciente à Clínica
```bash
curl -X POST http://localhost:3000/clinics/$CLINIC_ID/patients \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "'$PATIENT_USER_ID'",
    "firstName": "Maria",
    "lastName": "Silva",
    "cpf": "12345678901",
    "rg": "1234567",
    "dateOfBirth": "1990-05-15",
    "phone": "11-99999-7777",
    "email": "maria.silva@email.com",
    "address": "Rua Paciente, 456",
    "city": "São Paulo",
    "state": "SP",
    "zipCode": "01234-567",
    "healthInsurance": "Unimed",
    "healthInsuranceNumber": "123456789",
    "emergencyContact": "João Silva",
    "emergencyPhone": "11-99999-6666"
  }'
```

**Copiar o patientId:**
```bash
export PATIENT_ID="uuid-paciente"
```

### Listar Pacientes
```bash
curl -X GET http://localhost:3000/clinics/$CLINIC_ID/patients \
  -H "Authorization: Bearer $TOKEN"
```

### Buscar Paciente
```bash
curl -X GET "http://localhost:3000/clinics/$CLINIC_ID/patients/search?q=Maria" \
  -H "Authorization: Bearer $TOKEN"
```

---

## 📅 5. Appointments Flow (O Principal!)

### Horários Disponíveis
```bash
curl -X GET "http://localhost:3000/clinics/$CLINIC_ID/appointments/available-slots/$PROF_ID?date=2026-08-20&duration=60" \
  -H "Authorization: Bearer $TOKEN"
```

**Resposta:**
```json
[
  {
    "start": "2026-08-20T08:00:00.000Z",
    "end": "2026-08-20T09:00:00.000Z",
    "available": true
  },
  {
    "start": "2026-08-20T09:00:00.000Z",
    "end": "2026-08-20T10:00:00.000Z",
    "available": true
  }
]
```

### Criar Agendamento
```bash
curl -X POST http://localhost:3000/clinics/$CLINIC_ID/appointments \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "patientId": "'$PATIENT_ID'",
    "professionalId": "'$PROF_ID'",
    "startTime": "2026-08-20T10:00:00Z",
    "endTime": "2026-08-20T11:00:00Z",
    "notes": "Primeira avaliação",
    "value": 150.00
  }'
```

**Copiar o appointmentId:**
```bash
export APT_ID="uuid-agendamento"
```

### Listar Agendamentos
```bash
curl -X GET http://localhost:3000/clinics/$CLINIC_ID/appointments \
  -H "Authorization: Bearer $TOKEN"
```

### Filtrar Agendamentos por Paciente
```bash
curl -X GET "http://localhost:3000/clinics/$CLINIC_ID/appointments?patientId=$PATIENT_ID" \
  -H "Authorization: Bearer $TOKEN"
```

### Filtrar por Data
```bash
curl -X GET "http://localhost:3000/clinics/$CLINIC_ID/appointments?startDate=2026-08-20&endDate=2026-08-21" \
  -H "Authorization: Bearer $TOKEN"
```

### Filtrar por Status
```bash
curl -X GET "http://localhost:3000/clinics/$CLINIC_ID/appointments?status=pending" \
  -H "Authorization: Bearer $TOKEN"
```

### Mudar Status (Confirmar)
```bash
curl -X PUT http://localhost:3000/clinics/$CLINIC_ID/appointments/$APT_ID/status \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "confirmed"
  }'
```

### Mudar Status (Completado)
```bash
curl -X PUT http://localhost:3000/clinics/$CLINIC_ID/appointments/$APT_ID/status \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "completed"
  }'
```

### Mudar Status (Cancelar)
```bash
curl -X PUT http://localhost:3000/clinics/$CLINIC_ID/appointments/$APT_ID/status \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "cancelled"
  }'
```

### Ver Agendamento
```bash
curl -X GET http://localhost:3000/clinics/$CLINIC_ID/appointments/$APT_ID \
  -H "Authorization: Bearer $TOKEN"
```

### Atualizar Agendamento
```bash
curl -X PUT http://localhost:3000/clinics/$CLINIC_ID/appointments/$APT_ID \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "notes": "Avaliação - Não apresentou dor no joelho"
  }'
```

### Deletar Agendamento
```bash
curl -X DELETE http://localhost:3000/clinics/$CLINIC_ID/appointments/$APT_ID \
  -H "Authorization: Bearer $TOKEN"
```

---

## 🧪 Script Completo de Teste

```bash
#!/bin/bash

# Setup
NODE_ENV=development
API="http://localhost:3000"
TOKEN=""
CLINIC_ID=""
PROF_ID=""
PATIENT_ID=""
APT_ID=""

# 1. Auth
echo "1. Registrando usuário admin..."
REGISTER=$(curl -s -X POST $API/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@test.com",
    "password": "test123",
    "firstName": "Admin",
    "lastName": "Test"
  }')
TOKEN=$(echo $REGISTER | jq -r '.access_token')
echo "Token: $TOKEN"

# 2. Criar Clínica
echo -e "\n2. Criando clínica..."
CLINIC=$(curl -s -X POST $API/clinics \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Clínica Teste",
    "email": "teste@test.com",
    "phone": "11-99999-9999"
  }')
CLINIC_ID=$(echo $CLINIC | jq -r '.id')
echo "Clinic ID: $CLINIC_ID"

# 3. Registrar Profissional
echo -e "\n3. Registrando profissional..."
PROF_REG=$(curl -s -X POST $API/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "prof@test.com",
    "password": "test123",
    "firstName": "Prof",
    "lastName": "Test",
    "role": "professional"
  }')
PROF_USER_ID=$(echo $PROF_REG | jq -r '.user.id')

echo -e "\n4. Adicionando profissional..."
PROF=$(curl -s -X POST $API/clinics/$CLINIC_ID/professionals \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "'$PROF_USER_ID'",
    "specialty": "Fisioterapia",
    "workDays": ["monday","tuesday","wednesday","thursday","friday"],
    "workStartTime": "08:00",
    "workEndTime": "18:00"
  }')
PROF_ID=$(echo $PROF | jq -r '.id')
echo "Professional ID: $PROF_ID"

# 4. Registrar Paciente
echo -e "\n5. Registrando paciente..."
PATIENT_REG=$(curl -s -X POST $API/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "patient@test.com",
    "password": "test123",
    "firstName": "Patient",
    "lastName": "Test",
    "role": "patient"
  }')
PATIENT_USER_ID=$(echo $PATIENT_REG | jq -r '.user.id')

echo -e "\n6. Adicionando paciente..."
PATIENT=$(curl -s -X POST $API/clinics/$CLINIC_ID/patients \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "'$PATIENT_USER_ID'",
    "firstName": "Patient",
    "lastName": "Test",
    "cpf": "12345678901",
    "dateOfBirth": "1990-01-15"
  }')
PATIENT_ID=$(echo $PATIENT | jq -r '.id')
echo "Patient ID: $PATIENT_ID"

# 5. Criar Agendamento
echo -e "\n7. Criando agendamento..."
APT=$(curl -s -X POST $API/clinics/$CLINIC_ID/appointments \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "patientId": "'$PATIENT_ID'",
    "professionalId": "'$PROF_ID'",
    "startTime": "2026-08-20T10:00:00Z",
    "endTime": "2026-08-20T11:00:00Z",
    "notes": "Teste"
  }')
APT_ID=$(echo $APT | jq -r '.id')
echo "Appointment ID: $APT_ID"

echo -e "\n✅ Todos os testes completados!"
echo "Salve esses IDs para mais testes:"
echo "TOKEN=$TOKEN"
echo "CLINIC_ID=$CLINIC_ID"
echo "PROF_ID=$PROF_ID"
echo "PATIENT_ID=$PATIENT_ID"
echo "APT_ID=$APT_ID"
```

---

## 🎯 Checklist de Teste

- [ ] Auth - Registrar
- [ ] Auth - Login
- [ ] Auth - Profile
- [ ] Clinics - Criar
- [ ] Clinics - Listar
- [ ] Clinics - Atualizar
- [ ] Professionals - Adicionar
- [ ] Professionals - Listar
- [ ] Patients - Adicionar
- [ ] Patients - Listar
- [ ] Patients - Buscar
- [ ] Appointments - Horários livres
- [ ] Appointments - Criar
- [ ] Appointments - Listar
- [ ] Appointments - Filtrar por paciente
- [ ] Appointments - Filtrar por data
- [ ] Appointments - Mudar status
- [ ] Appointments - Atualizar
- [ ] Appointments - Deletar

---

**Sucesso? 🎉 Agora você pode começar o frontend!**

