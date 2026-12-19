import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, In } from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../../appointments/entities/appointment.entity';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { Professional } from '../../professionals/entities/professional.entity';
import { formatLocal } from '../../../shared/time/local-format';
import { ReportData, sumMoney } from '../report-data';

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  [AppointmentStatus.PENDING]: 'Pendente',
  [AppointmentStatus.CONFIRMED]: 'Confirmado',
  [AppointmentStatus.COMPLETED]: 'Realizado',
  [AppointmentStatus.CANCELLED]: 'Cancelado',
  [AppointmentStatus.NO_SHOW]: 'Faltou',
  [AppointmentStatus.NO_SHOW_WITHOUT_WARNING]: 'Faltou sem aviso',
  [AppointmentStatus.RESCHEDULED]: 'Reagendado',
};

type AppointmentsColumn =
  | 'Data'
  | 'Hora'
  | 'Paciente'
  | 'Profissional'
  | 'Duração (min)'
  | 'Status'
  | 'Valor';
type FinancialColumn = 'Data' | 'Quantidade' | 'Valor Total' | 'Valor Médio';
type ProfessionalsColumn =
  'Profissional' | 'Total de Consultas' | 'Faturamento' | 'Consulta Média';

@Injectable()
export class ReportService {
  constructor(
    @InjectRepository(Appointment)
    private appointmentsRepository: Repository<Appointment>,
    @InjectRepository(Patient)
    private patientsRepository: Repository<Patient>,
    @InjectRepository(Professional)
    private professionalsRepository: Repository<Professional>,
  ) {}

  async generateAppointmentsReport(
    clinicId: string,
    startDate: Date,
    endDate: Date,
    status?: AppointmentStatus,
  ): Promise<ReportData<AppointmentsColumn>> {
    const timeZone = await this.clinicTimeZone(clinicId);
    const query = this.appointmentsRepository
      .createQueryBuilder('apt')
      .where('apt.clinicId = :clinicId', { clinicId })
      .andWhere('apt.startTime BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });

    if (status) {
      query.andWhere('apt.status = :status', { status });
    }

    const appointments = await query.orderBy('apt.startTime', 'DESC').getMany();

    if (appointments.length === 0) {
      throw new NotFoundException(
        'Nenhum agendamento encontrado para este período',
      );
    }

    const names = await this.namesOf(clinicId, appointments);
    const data = appointments.map((apt) => ({
      Data: formatLocal(apt.startTime, timeZone, 'date'),
      Hora: formatLocal(apt.startTime, timeZone, 'time'),
      Paciente: apt.patientId ? (names.patients.get(apt.patientId) ?? '') : '',
      Profissional: names.professionals.get(apt.professionalId) ?? '',
      'Duração (min)': Math.round(
        (apt.endTime.getTime() - apt.startTime.getTime()) / 60000,
      ),
      Status: STATUS_LABELS[apt.status],
      Valor: apt.value || 0,
    }));

    return {
      title: 'Relatório de Agendamentos',
      sheet: 'Agendamentos',
      date: formatLocal(new Date(), timeZone, 'date'),
      period: periodLabel(startDate, endDate, timeZone),
      columns: [
        'Data',
        'Hora',
        'Paciente',
        'Profissional',
        'Duração (min)',
        'Status',
        'Valor',
      ],
      money: ['Valor'],
      data,
      // No sum here: the list also has cancelled and missed appointments, which are not revenue.
      totals: {},
    };
  }

  async generateFinancialReport(
    clinicId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<ReportData<FinancialColumn>> {
    const timeZone = await this.clinicTimeZone(clinicId);
    const appointments = await this.appointmentsRepository.find({
      where: {
        clinicId,
        startTime: Between(startDate, endDate),
        status: AppointmentStatus.COMPLETED,
      },
      order: { startTime: 'DESC' },
    });

    if (appointments.length === 0) {
      throw new NotFoundException('Nenhum agendamento concluído neste período');
    }

    const groupedByDate = appointments.reduce(
      (acc, apt) => {
        const date = formatLocal(apt.startTime, timeZone, 'date');
        if (!acc[date]) {
          acc[date] = [];
        }
        acc[date].push(apt);
        return acc;
      },
      {} as Record<string, Appointment[]>,
    );

    const data = Object.entries(groupedByDate).map(([date, apts]) => ({
      Data: date,
      Quantidade: apts.length,
      'Valor Total': revenueOf(apts),
      'Valor Médio': averageOf(apts),
    }));

    return {
      title: 'Relatório Financeiro',
      sheet: 'Financeiro',
      date: formatLocal(new Date(), timeZone, 'date'),
      period: periodLabel(startDate, endDate, timeZone),
      columns: ['Data', 'Quantidade', 'Valor Total', 'Valor Médio'],
      money: ['Valor Total', 'Valor Médio'],
      data,
      totals: {
        Data: 'Total',
        Quantidade: appointments.length,
        'Valor Total': revenueOf(appointments),
        'Valor Médio': averageOf(appointments),
      },
    };
  }

  async generateProfessionalReport(
    clinicId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<ReportData<ProfessionalsColumn>> {
    const timeZone = await this.clinicTimeZone(clinicId);
    const appointments = await this.appointmentsRepository.find({
      where: {
        clinicId,
        startTime: Between(startDate, endDate),
        status: AppointmentStatus.COMPLETED,
      },
    });

    const groupedByProfessional = appointments.reduce(
      (acc, apt) => {
        if (!acc[apt.professionalId]) {
          acc[apt.professionalId] = [];
        }
        acc[apt.professionalId].push(apt);
        return acc;
      },
      {} as Record<string, Appointment[]>,
    );

    const names = await this.namesOf(clinicId, appointments);
    const data = Object.entries(groupedByProfessional).map(
      ([profId, apts]) => ({
        Profissional: names.professionals.get(profId) ?? '',
        'Total de Consultas': apts.length,
        Faturamento: revenueOf(apts),
        'Consulta Média': averageOf(apts),
      }),
    );

    return {
      title: 'Relatório por Profissional',
      sheet: 'Profissionais',
      date: formatLocal(new Date(), timeZone, 'date'),
      period: periodLabel(startDate, endDate, timeZone),
      columns: [
        'Profissional',
        'Total de Consultas',
        'Faturamento',
        'Consulta Média',
      ],
      money: ['Faturamento', 'Consulta Média'],
      data,
      totals: {
        Profissional: 'Total',
        'Total de Consultas': appointments.length,
        Faturamento: revenueOf(appointments),
        'Consulta Média': averageOf(appointments),
      },
    };
  }

  /** Report dates are the clinic's wall clock, not the server's. */
  async clinicTimeZone(clinicId: string): Promise<string | undefined> {
    const clinic = await this.appointmentsRepository.manager.findOne(Clinic, {
      where: { id: clinicId },
      select: { id: true, timeZone: true },
    });
    return clinic?.timeZone;
  }

  /**
   * Display names for the people in a report, in two queries whatever the
   * number of rows. Appointments carry ids only (no TypeORM relations), so
   * the names are looked up here instead of joined.
   */
  private async namesOf(
    clinicId: string,
    appointments: Appointment[],
  ): Promise<{
    patients: Map<string, string>;
    professionals: Map<string, string>;
  }> {
    const patientIds = [
      ...new Set(appointments.map((a) => a.patientId).filter(Boolean)),
    ];
    const professionalIds = [
      ...new Set(appointments.map((a) => a.professionalId)),
    ];
    const fullName = (p: { firstName: string; lastName: string | null }) =>
      [p.firstName, p.lastName].filter(Boolean).join(' ');

    type Named = { id: string; firstName: string; lastName: string | null };
    const toMap = (rows: Named[]) =>
      new Map<string, string>(rows.map((row) => [row.id, fullName(row)]));
    const select = { id: true, firstName: true, lastName: true } as const;

    const [patients, professionals]: [Named[], Named[]] = await Promise.all([
      patientIds.length
        ? this.patientsRepository.find({
            where: { clinicId, id: In(patientIds) },
            select,
          })
        : Promise.resolve([]),
      professionalIds.length
        ? this.professionalsRepository.find({
            where: { clinicId, id: In(professionalIds) },
            select,
          })
        : Promise.resolve([]),
    ]);

    return { patients: toMap(patients), professionals: toMap(professionals) };
  }
}

const revenueOf = (appointments: Appointment[]): number =>
  sumMoney(appointments.map((appointment) => appointment.value));

const averageOf = (appointments: Appointment[]): number =>
  appointments.length > 0
    ? Math.round((revenueOf(appointments) / appointments.length) * 100) / 100
    : 0;

const periodLabel = (start: Date, end: Date, timeZone?: string): string =>
  `${formatLocal(start, timeZone, 'date')} a ${formatLocal(end, timeZone, 'date')}`;
