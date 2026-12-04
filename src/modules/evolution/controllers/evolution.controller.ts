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
} from '@nestjs/common';
import { EvolutionService } from '../services/evolution.service';
import { CreateEvolutionDto } from '../dto/create-evolution.dto';
import { UpdateEvolutionDto } from '../dto/update-evolution.dto';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../shared/guards/clinic-membership.guard';

@Controller('clinics/:clinicId/evolutions')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard)
export class EvolutionController {
  constructor(private evolutionService: EvolutionService) {}

  @Post()
  async create(
    @Param('clinicId') clinicId: string,
    @Body() dto: CreateEvolutionDto,
  ) {
    return this.evolutionService.create(dto, clinicId);
  }

  @Get()
  async findAll(
    @Param('clinicId') clinicId: string,
    @Query('patientId') patientId?: string,
    @Query('professionalId') professionalId?: string,
    @Query('appointmentId') appointmentId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.evolutionService.findAll(clinicId, {
      patientId,
      professionalId,
      appointmentId,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    });
  }

  @Get('patient/:patientId')
  async findByPatient(
    @Param('clinicId') clinicId: string,
    @Param('patientId') patientId: string,
  ) {
    return this.evolutionService.findByPatient(patientId, clinicId);
  }

  @Get('appointment/:appointmentId')
  async findByAppointment(
    @Param('clinicId') clinicId: string,
    @Param('appointmentId') appointmentId: string,
  ) {
    return this.evolutionService.findByAppointment(appointmentId, clinicId);
  }

  @Get(':id')
  async findOne(@Param('clinicId') clinicId: string, @Param('id') id: string) {
    return this.evolutionService.findById(id, clinicId);
  }

  @Put(':id')
  async update(
    @Param('clinicId') clinicId: string,
    @Param('id') id: string,
    @Body() dto: UpdateEvolutionDto,
  ) {
    return this.evolutionService.update(id, dto, clinicId);
  }

  @Delete(':id')
  async delete(@Param('clinicId') clinicId: string, @Param('id') id: string) {
    return this.evolutionService.delete(id, clinicId);
  }
}
