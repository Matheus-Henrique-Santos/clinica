import {
  Controller,
  Headers,
  HttpCode,
  Inject,
  Logger,
  NotFoundException,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { appConfig } from '../../config';
import { SchedulingDriverName } from '../../config/env.validation';
import {
  Appointment,
  AppointmentStatus,
} from '../appointments/entities/appointment.entity';
import { AppointmentStatusChange } from '../appointments/entities/appointment-status-change.entity';
import { PatientNotices } from '../notifications/services/patient-notices.service';
import { ACTIVE_STATUSES } from '../availability/services/availability.service';
import { SCHEDULING_PORT, type SchedulingPort } from './scheduling.port';
import { verifyAgendaWebhook } from './webhook-signature';

interface AgendaEvent {
  type?: unknown;
  data?: { id?: unknown; metadata?: { clinic_id?: unknown } };
}

/**
 * Receives the shared agenda service's events. Only a cancellation made
 * there (by another system or an operator) changes anything here: the
 * appointment it held is cancelled, once, whatever the number of deliveries.
 */
@ApiTags('Integrações')
@Controller('integrations/agenda')
export class AgendaWebhookController {
  private readonly logger = new Logger(AgendaWebhookController.name);

  constructor(
    @Inject(SCHEDULING_PORT) private readonly scheduling: SchedulingPort,
    private readonly dataSource: DataSource,
    private readonly notices: PatientNotices,
  ) {}

  @Post('webhook')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Eventos do serviço de agenda compartilhado',
    description:
      'Chamado pelo serviço de agenda (SCHEDULING_DRIVER=agenda-api), não por usuários. A autenticação é a assinatura HMAC-SHA256 do corpo; `booking.cancelled` cancela o atendimento ligado à reserva, uma única vez. Outros eventos são ignorados.',
  })
  @ApiHeader({
    name: 'X-Agenda-Signature',
    required: true,
    description: 't=<unix>,v1=<hex HMAC-SHA256 de "t.corpo"> (janela de 5 min)',
  })
  @ApiNoContentResponse({ description: 'Evento aceito (ou ignorado).' })
  @ApiUnauthorizedResponse({ description: 'Assinatura ausente ou inválida.' })
  @ApiNotFoundResponse({ description: 'Driver de agenda local em uso.' })
  async receive(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-agenda-signature') signature: string | undefined,
  ): Promise<void> {
    if (this.scheduling.driver !== SchedulingDriverName.AgendaApi) {
      throw new NotFoundException();
    }
    const body = request.rawBody;
    if (
      !body ||
      !verifyAgendaWebhook(
        signature,
        body,
        appConfig().scheduling.webhookSecret,
      )
    ) {
      throw new UnauthorizedException('Assinatura inválida');
    }

    const event = parse(body);
    if (event?.type !== 'booking.cancelled') return;
    const bookingId = event.data?.id;
    if (typeof bookingId !== 'string' || bookingId === '') return;

    const clinicId = event.data?.metadata?.clinic_id;

    const cancelled = await this.dataSource.transaction(async (manager) => {
      const appointment = await manager.findOne(Appointment, {
        where: { agendaBookingId: bookingId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!appointment) return null;
      // The booking was made with this clinic's id in its metadata; an event
      // naming another clinic is not about this appointment.
      if (clinicId !== undefined && clinicId !== appointment.clinicId) {
        this.logger.warn(
          `Ignored booking.cancelled for ${bookingId}: clinic does not match`,
        );
        return null;
      }
      // Already cancelled there: nothing left to release, so the booking id
      // is dropped and the release sweep leaves it alone.
      const wasActive = ACTIVE_STATUSES.includes(appointment.status);
      await manager.update(
        Appointment,
        { id: appointment.id, clinicId: appointment.clinicId },
        wasActive
          ? { status: AppointmentStatus.CANCELLED, agendaBookingId: null }
          : { agendaBookingId: null },
      );
      if (wasActive) {
        // No one of the clinic did it: the history row has no author.
        await manager.insert(AppointmentStatusChange, {
          clinicId: appointment.clinicId,
          appointmentId: appointment.id,
          fromStatus: appointment.status,
          toStatus: AppointmentStatus.CANCELLED,
          userId: null,
        });
      }
      return wasActive ? appointment : null;
    });
    if (cancelled) await this.notices.cancelled(cancelled);
  }
}

function parse(body: Buffer): AgendaEvent | null {
  try {
    const parsed: unknown = JSON.parse(body.toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}
