import { ApiTags } from '@nestjs/swagger';
import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Body,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AppointmentsService } from '../../services/appointments/appointments.service';
import { CreateAppointmentDto } from '../../dto/create-appointment.dto';
import { UpdateAppointmentDto } from '../../dto/update-appointment.dto';
import { ChangeStatusDto } from '../../dto/change-status.dto';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../../shared/guards/clinic-membership.guard';
import { OwnAppointmentGuard } from '../../guards/own-agenda.guard';
import { ListAppointmentsQuery } from '../../dto/list-appointments.query';
import { CurrentUser } from '../../../../shared/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../../shared/types/authenticated-user';

@ApiTags('Agendamentos')
@Controller('clinics/:clinicId/appointments')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, OwnAppointmentGuard)
export class AppointmentsController {
  constructor(private appointmentsService: AppointmentsService) {}

  @Post()
  async create(
    @Param('clinicId') clinicId: string,
    @Body() dto: CreateAppointmentDto,
  ) {
    return this.appointmentsService.create(dto, clinicId);
  }

  @Get()
  async findAll(
    @Param('clinicId') clinicId: string,
    @Query() query: ListAppointmentsQuery,
  ) {
    return this.appointmentsService.findAll(clinicId, query);
  }

  @Get(':id')
  async findOne(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appointmentsService.findById(id, clinicId);
  }

  @Put(':id')
  async update(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentDto,
  ) {
    return this.appointmentsService.update(id, dto, clinicId);
  }

  @Put(':id/status')
  async changeStatus(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.appointmentsService.changeStatus(id, dto, clinicId, user.id);
  }

  /** Done or no-show back to confirmed, shortly after it was marked. */
  @Post(':id/undo-outcome')
  @HttpCode(200)
  async undoOutcome(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.appointmentsService.undoOutcome(id, clinicId, user.id);
  }

  @Delete(':id')
  async delete(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.appointmentsService.delete(id, clinicId, user.id);
  }
}
