import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseDatePipe,
} from '@nestjs/common';
import { AppointmentsService } from '../../services/appointments/appointments.service';
import { CreateAppointmentDto } from '../../dto/create-appointment.dto';
import { UpdateAppointmentDto } from '../../dto/update-appointment.dto';
import { ChangeStatusDto } from '../../dto/change-status.dto';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../../shared/guards/clinic-membership.guard';
import { AppointmentStatus } from '../../entities/appointment.entity';

@Controller('clinics/:clinicId/appointments')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard)
export class AppointmentsController {
  constructor(private appointmentsService: AppointmentsService) {}

  @Post()
  async create(@Param('clinicId') clinicId: string, @Body() dto: CreateAppointmentDto) {
    return this.appointmentsService.create(dto, clinicId);
  }

  @Get()
  async findAll(
    @Param('clinicId') clinicId: string,
    @Query('patientId') patientId?: string,
    @Query('professionalId') professionalId?: string,
    @Query('status') status?: AppointmentStatus,
    @Query('roomId') roomId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.appointmentsService.findAll(clinicId, {
      patientId,
      professionalId,
      status,
      roomId,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    });
  }

  @Get('available-slots/:professionalId')
  async getAvailableSlots(
    @Param('clinicId') clinicId: string,
    @Param('professionalId') professionalId: string,
    @Query('date') date: string,
    @Query('duration') duration?: string,
  ) {
    return this.appointmentsService.getAvailableSlots(
      clinicId,
      professionalId,
      new Date(date),
      duration ? parseInt(duration) : 60,
    );
  }

  @Get(':id')
  async findOne(@Param('clinicId') clinicId: string, @Param('id') id: string) {
    return this.appointmentsService.findById(id, clinicId);
  }

  @Put(':id')
  async update(
    @Param('clinicId') clinicId: string,
    @Param('id') id: string,
    @Body() dto: UpdateAppointmentDto,
  ) {
    return this.appointmentsService.update(id, dto, clinicId);
  }

  @Put(':id/status')
  async changeStatus(
    @Param('clinicId') clinicId: string,
    @Param('id') id: string,
    @Body() dto: ChangeStatusDto,
  ) {
    return this.appointmentsService.changeStatus(id, dto, clinicId);
  }

  @Delete(':id')
  async delete(@Param('clinicId') clinicId: string, @Param('id') id: string) {
    return this.appointmentsService.delete(id, clinicId);
  }
}
