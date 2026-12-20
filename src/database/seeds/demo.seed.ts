import * as bcrypt from 'bcrypt';
import { DataSource, EntityManager, Like } from 'typeorm';
import { User, UserRole } from '../../modules/auth/entities/user.entity';
import { Clinic } from '../../modules/clinics/entities/clinic.entity';
import { Professional } from '../../modules/professionals/entities/professional.entity';
import { Patient } from '../../modules/patients/entities/patient.entity';
import { AppointmentType } from '../../modules/availability/entities/appointment-type.entity';
import {
  Appointment,
  AppointmentStatus,
} from '../../modules/appointments/entities/appointment.entity';
import { Evolution } from '../../modules/evolution/entities/evolution.entity';
import { randomUUID } from 'node:crypto';
import { wallClock } from '../../modules/availability/domain/zoned-time';
import { nationalHolidaysBetween } from '../../modules/holidays/domain/national-holidays';
import { parseCalendarDate } from '../../modules/holidays/domain/calendar-date';
import {
  recordHash,
  RecordStatus,
  RecordType,
} from '../../modules/evolution/domain/clinical-record';

export const DEMO_CLINIC_NAME = 'Clínica controlador_agendas (demonstração)';
export const DEMO_PASSWORD = 'controlador-agendas-demo';
const DEMO_EMAIL_DOMAIN = 'controlador-agendas.local';
const DEMO_TIME_ZONE = 'America/Sao_Paulo';

/**
 * The demo clinic ships accounts with a published password, so it is never
 * created in production — there is no flag to force it.
 */
export function shouldSeedDemo(env: NodeJS.ProcessEnv): boolean {
  return (env.NODE_ENV ?? 'development') !== 'production';
}

/** Fictitious people only: names, e-mails (.local) and no documents. */
const STAFF = [
  {
    email: 'dona@controlador-agendas.local',
    firstName: 'Helena',
    lastName: 'Duarte',
    role: UserRole.CLINIC_OWNER,
  },
  {
    email: 'recepcao@controlador-agendas.local',
    firstName: 'Bianca',
    lastName: 'Moraes',
    role: UserRole.RECEPTIONIST,
  },
];

const PROFESSIONALS = [
  {
    email: 'rafael@controlador-agendas.local',
    firstName: 'Rafael',
    lastName: 'Teixeira',
    specialty: 'Fisioterapia ortopédica',
    licenseNumber: 'CREFITO-0 000000-F',
  },
  {
    email: 'lia@controlador-agendas.local',
    firstName: 'Lia',
    lastName: 'Nogueira',
    specialty: 'Pilates clínico',
    licenseNumber: 'CREFITO-0 000001-F',
  },
];

const PATIENTS = [
  ['Marcos', 'Albuquerque', 'Lombalgia crônica'],
  ['Joana', 'Ribeiro', 'Pós-operatório de LCA'],
  ['Pedro', 'Saldanha', 'Tendinopatia do manguito rotador'],
  ['Clara', 'Mendonça', 'Cervicalgia'],
  ['Tiago', 'Fontes', 'Entorse de tornozelo'],
  ['Renata', 'Vasconcelos', 'Fascite plantar'],
] as const;

export interface SeedResult {
  created: boolean;
  clinicId: string;
}

/**
 * Creates one demo clinic with staff, professionals, patients, two weeks of
 * agenda around `today` and evolutions for the sessions already done.
 * Idempotent: if the demo clinic exists, its data is left as it is.
 */
export async function seedDemoData(
  dataSource: DataSource,
  today: Date = new Date(),
): Promise<SeedResult> {
  return dataSource.transaction(async (manager) => {
    const existing = await manager.findOne(Clinic, {
      where: { name: DEMO_CLINIC_NAME },
    });
    if (existing) {
      // Their password is published on purpose: nobody has to change it, even
      // in a database created before the migration that asks the staff to.
      await manager.update(
        User,
        { clinicId: existing.id, email: Like(`%@${DEMO_EMAIL_DOMAIN}`) },
        { mustChangePassword: false },
      );
      return { created: false, clinicId: existing.id };
    }

    const password = await bcrypt.hash(DEMO_PASSWORD, 10);
    const [owner, ...otherStaff] = await manager.save(
      User,
      STAFF.map((person) => manager.create(User, { ...person, password })),
    );

    const clinic = await manager.save(
      Clinic,
      manager.create(Clinic, {
        name: DEMO_CLINIC_NAME,
        description: 'Dados fictícios para desenvolvimento',
        ownerUserId: owner.id,
        numberOfRooms: 3,
        phone: '(00) 0000-0000',
        email: 'contato@controlador-agendas.local',
        timeZone: DEMO_TIME_ZONE,
        // Fictitious records: the assistant is on, as if the owner consented
        // (a real clinic starts off and the owner decides in Configurações).
        aiEnabled: true,
        aiEnabledAt: today,
        aiEnabledBy: owner.id,
      }),
    );
    await manager.update(
      User,
      [owner.id, ...otherStaff.map((user) => user.id)],
      { clinicId: clinic.id },
    );

    const professionals = await createProfessionals(
      manager,
      clinic.id,
      password,
    );
    const patients = await manager.save(
      Patient,
      PATIENTS.map(([firstName, lastName, diagnosis], index) =>
        manager.create(Patient, {
          clinicId: clinic.id,
          firstName,
          lastName,
          diagnosis,
          email: `${firstName.toLowerCase()}@paciente.controlador-agendas.local`,
          phone: `(00) 90000-000${index}`,
          healthInsurance: index % 2 === 0 ? 'Particular' : 'Convênio Demo',
        }),
      ),
    );

    await manager.save(
      AppointmentType,
      APPOINTMENT_TYPES.map(([name, durationMinutes, defaultPrice]) =>
        manager.create(AppointmentType, {
          clinicId: clinic.id,
          name,
          durationMinutes,
          defaultPrice,
        }),
      ),
    );

    await createAgenda(manager, clinic.id, professionals, patients, today);

    return { created: true, clinicId: clinic.id };
  });
}

/** Session kinds offered by the demo clinic (name, minutes, price). */
const APPOINTMENT_TYPES: ReadonlyArray<[string, number, number]> = [
  ['Avaliação inicial', 60, 180],
  ['Sessão de fisioterapia', 50, 150],
  ['Pilates em grupo', 60, 90],
  ['Retorno', 30, 80],
];

async function createProfessionals(
  manager: EntityManager,
  clinicId: string,
  password: string,
): Promise<Professional[]> {
  const result: Professional[] = [];

  for (const data of PROFESSIONALS) {
    const user = await manager.save(
      User,
      manager.create(User, {
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        password,
        role: UserRole.PROFESSIONAL,
        clinicId,
      }),
    );
    result.push(
      await manager.save(
        Professional,
        manager.create(Professional, {
          ...data,
          userId: user.id,
          clinicId,
          workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
          workStartTime: '08:00',
          workEndTime: '18:00',
        }),
      ),
    );
  }

  return result;
}

/**
 * Working days from 7 days ago to 7 days ahead, four sessions a day per
 * professional at fixed hours (UTC-3 → 11:00/13:00/17:00/19:00 UTC).
 */
async function createAgenda(
  manager: EntityManager,
  clinicId: string,
  professionals: Professional[],
  patients: Patient[],
  today: Date,
): Promise<void> {
  const hoursUtc = [11, 13, 17, 19];
  // Days follow the clinic's calendar: after 21:00 in Brazil UTC is already
  // tomorrow, and the demo would open on an empty "today".
  const {
    year,
    month,
    day: dayOfMonth,
  } = parseCalendarDate(wallClock(today, DEMO_TIME_ZONE).date);
  const startOfToday = Date.UTC(year, month - 1, dayOfMonth);
  let turn = 0;

  for (let offset = -7; offset <= 7; offset++) {
    const day = new Date(startOfToday + offset * 86_400_000);
    if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
    const date = day.toISOString().slice(0, 10);
    if (nationalHolidaysBetween(date, date).length > 0) continue;

    for (const professional of professionals) {
      for (const hour of hoursUtc) {
        const patient = patients[turn++ % patients.length];
        const startTime = new Date(day.getTime() + hour * 3_600_000);
        const endTime = new Date(startTime.getTime() + 50 * 60_000);
        const past = offset < 0;
        const status = past
          ? turn % 7 === 0
            ? AppointmentStatus.NO_SHOW
            : AppointmentStatus.COMPLETED
          : offset === 0
            ? AppointmentStatus.CONFIRMED
            : AppointmentStatus.PENDING;

        const appointment = await manager.save(
          Appointment,
          manager.create(Appointment, {
            clinicId,
            professionalId: professional.id,
            patientId: patient.id,
            startTime,
            endTime,
            status,
            value: 150,
          }),
        );

        // The last session of the latest days is still waiting for its
        // record, so the home screen has something to show.
        const awaitingRecord = offset >= -3 && hour === hoursUtc.at(-1);
        if (status === AppointmentStatus.COMPLETED && !awaitingRecord) {
          const content = {
            subjective: 'Paciente tolerou bem a sessão e relata melhora.',
            objective: `Queixa principal: ${patient.diagnosis.toLowerCase()}.`,
            assessment: null,
            plan: 'Terapia manual, exercícios terapêuticos e orientações domiciliares. Manter conduta.',
          };
          // Past sessions come signed, as a real record would be.
          const evolution = manager.create(Evolution, {
            id: randomUUID(),
            clinicId,
            appointmentId: appointment.id,
            patientId: patient.id,
            professionalId: professional.id,
            evolutionDate: day.toISOString().slice(0, 10),
            authorUserId: professional.userId,
            ...content,
            status: RecordStatus.SIGNED,
            signedAt: endTime,
            signedByUserId: professional.userId,
          });
          evolution.contentHash = recordHash(
            RecordType.EVOLUTION,
            evolution,
            professional.userId,
          );
          await manager.save(Evolution, evolution);
        }
      }
    }
  }
}
