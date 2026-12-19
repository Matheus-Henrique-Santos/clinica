import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DataSource, EntityTarget } from 'typeorm';
import type { AuthenticatedRequest } from '../../../shared/types/authenticated-user';
import { UserRole } from '../../auth/entities/user.entity';
import { Professional } from '../../professionals/entities/professional.entity';
import { AppointmentSeries } from '../entities/appointment-series.entity';
import { Appointment } from '../entities/appointment.entity';

type Booking = Pick<Appointment, 'id' | 'clinicId' | 'professionalId'>;

const OTHERS =
  'Profissionais só marcam e alteram os próprios atendimentos. Peça à recepção ou ao dono da clínica.';

/**
 * A professional sees the whole agenda but writes only to their own: neither
 * the booking in the route nor the professional in the body may be someone
 * else's. Owner and reception manage everyone's.
 */
abstract class OwnAgendaGuard implements CanActivate {
  /** What `:id` stands for in the routes of the controller. */
  protected abstract readonly target: EntityTarget<Booking>;

  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const { user } = request;
    if (request.method === 'GET' || user?.role !== UserRole.PROFESSIONAL) {
      return true;
    }

    const clinicId = request.params.clinicId as string;
    const id = request.params.id as string | undefined;
    const body = (request.body ?? {}) as { professionalId?: unknown };

    const { manager } = this.dataSource;
    const own = await manager.findOne(Professional, {
      where: { userId: user.id, clinicId, isActive: true },
      select: { id: true },
    });
    if (!own) throw new ForbiddenException(OTHERS);
    if (body.professionalId !== undefined && body.professionalId !== own.id) {
      throw new ForbiddenException(OTHERS);
    }
    if (!id) return true;
    // PostgreSQL also reads an id without hyphens. Guards run before the pipe
    // that refuses it, so letting it through would skip the check below.
    if (!isUUID(id)) throw new BadRequestException('Identificador inválido');

    const booking = await manager.findOne(this.target, {
      where: { id, clinicId },
      select: { id: true, professionalId: true },
    });
    // What does not exist is answered by the service, with a 404.
    if (booking && booking.professionalId !== own.id) {
      throw new ForbiddenException(OTHERS);
    }
    return true;
  }
}

@Injectable()
export class OwnAppointmentGuard extends OwnAgendaGuard {
  protected readonly target = Appointment;

  constructor(dataSource: DataSource) {
    super(dataSource);
  }
}

@Injectable()
export class OwnSeriesGuard extends OwnAgendaGuard {
  protected readonly target = AppointmentSeries;

  constructor(dataSource: DataSource) {
    super(dataSource);
  }
}
