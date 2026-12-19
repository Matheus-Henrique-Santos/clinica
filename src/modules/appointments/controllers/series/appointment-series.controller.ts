import { ApiTags } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '../../../auth/entities/user.entity';
import { CurrentUser } from '../../../../shared/decorators/current-user.decorator';
import { Roles } from '../../../../shared/decorators/roles.decorator';
import { ClinicMembershipGuard } from '../../../../shared/guards/clinic-membership.guard';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../shared/guards/roles.guard';
import type { AuthenticatedUser } from '../../../../shared/types/authenticated-user';
import {
  CreateSeriesDto,
  RescheduleSeriesDto,
  SeriesFollowingDto,
  SeriesRuleDto,
} from '../../dto/appointment-series.dto';
import { OwnSeriesGuard } from '../../guards/own-agenda.guard';
import { AppointmentSeriesService } from '../../services/series/appointment-series.service';

/** Clinic staff book packages; patients cannot. */
const STAFF = [
  UserRole.CLINIC_OWNER,
  UserRole.RECEPTIONIST,
  UserRole.PROFESSIONAL,
] as const;

@ApiTags('Pacotes de sessões')
@Controller('clinics/:clinicId/appointment-series')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard, OwnSeriesGuard)
@Roles(...STAFF)
export class AppointmentSeriesController {
  constructor(private readonly series: AppointmentSeriesService) {}

  /** Where each session would land; nothing is booked. */
  @Post('preview')
  @HttpCode(200)
  preview(@Param('clinicId') clinicId: string, @Body() dto: SeriesRuleDto) {
    return this.series.preview(clinicId, dto);
  }

  @Post()
  create(
    @Param('clinicId') clinicId: string,
    @Body() dto: CreateSeriesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.series.create(clinicId, dto, user.id);
  }

  @Get(':id')
  findOne(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.series.findOne(clinicId, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SeriesFollowingDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.series.cancelFollowing(clinicId, id, dto, user.role);
  }

  @Post(':id/reschedule')
  @HttpCode(200)
  reschedule(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleSeriesDto,
  ) {
    return this.series.rescheduleFollowing(clinicId, id, dto);
  }
}
