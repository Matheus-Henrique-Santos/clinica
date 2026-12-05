import { ApiTags } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '../../auth/entities/user.entity';
import { CurrentUser } from '../../../shared/decorators/current-user.decorator';
import { Roles } from '../../../shared/decorators/roles.decorator';
import { ClinicMembershipGuard } from '../../../shared/guards/clinic-membership.guard';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../../../shared/guards/roles.guard';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { DashboardQuery } from '../dto/dashboard.query';
import { DashboardService } from '../services/dashboard.service';

@ApiTags('Painel')
@Controller('clinics/:clinicId/dashboard')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Agenda, totals, attendance and pending records for one local day. */
  @Get()
  @Roles(UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL, UserRole.RECEPTIONIST)
  day(
    @Param('clinicId', ParseUUIDPipe) clinicId: string,
    @Query() { date }: DashboardQuery,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.dashboard.day(clinicId, user, date);
  }
}
