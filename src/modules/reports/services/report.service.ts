import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../../appointments/entities/appointment.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { Professional } from '../../professionals/entities/professional.entity';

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
  ) {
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

    const appointments = await query
      .leftJoinAndSelect('apt.patient', 'patient')
      .leftJoinAndSelect('apt.professional', 'professional')
      .orderBy('apt.startTime', 'DESC')
      .getMany();

    if (appointments.length === 0) {
      throw new NotFoundException(
        'Nenhum agendamento encontrado para este período',
      );
    }

    const data = appointments.map((apt) => ({
      Data: new Date(apt.startTime).toLocaleDateString('pt-BR'),
      Hora: new Date(apt.startTime).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      Paciente: apt.patientId,
      Profissional: apt.professionalId,
      'Duração (min)': Math.round(
        (apt.endTime.getTime() - apt.startTime.getTime()) / 60000,
      ),
      Status: apt.status,
      Valor: apt.value || 0,
    }));

    return {
      title: 'Relatório de Agendamentos',
      date: new Date().toLocaleDateString('pt-BR'),
      columns: [
        'Data',
        'Hora',
        'Paciente',
        'Profissional',
        'Duração (min)',
        'Status',
        'Valor',
      ],
      data,
    };
  }

  async generateFinancialReport(
    clinicId: string,
    startDate: Date,
    endDate: Date,
  ) {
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
        const date = new Date(apt.startTime).toLocaleDateString('pt-BR');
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
      'Valor Total': apts.reduce((sum, apt) => sum + (apt.value || 0), 0),
      'Valor Médio':
        apts.length > 0
          ? apts.reduce((sum, apt) => sum + (apt.value || 0), 0) / apts.length
          : 0,
    }));

    const totalValue = appointments.reduce(
      (sum, apt) => sum + (apt.value || 0),
      0,
    );
    const totalCount = appointments.length;

    return {
      title: 'Relatório Financeiro',
      date: new Date().toLocaleDateString('pt-BR'),
      columns: ['Data', 'Quantidade', 'Valor Total', 'Valor Médio'],
      data,
      summary: {
        period: `${startDate.toLocaleDateString('pt-BR')} - ${endDate.toLocaleDateString('pt-BR')}`,
        totalAppointments: totalCount,
        totalRevenue: totalValue,
        averageRevenue: totalCount > 0 ? totalValue / totalCount : 0,
      },
    };
  }

  async generateProfessionalReport(
    clinicId: string,
    startDate: Date,
    endDate: Date,
  ) {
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

    const data = Object.entries(groupedByProfessional).map(
      ([profId, apts]) => ({
        Profissional: profId,
        'Total de Consultas': apts.length,
        Faturamento: apts.reduce((sum, apt) => sum + (apt.value || 0), 0),
        'Consulta Média':
          apts.length > 0
            ? apts.reduce((sum, apt) => sum + (apt.value || 0), 0) / apts.length
            : 0,
      }),
    );

    return {
      title: 'Relatório por Profissional',
      date: new Date().toLocaleDateString('pt-BR'),
      columns: [
        'Profissional',
        'Total de Consultas',
        'Faturamento',
        'Consulta Média',
      ],
      data,
    };
  }
}
