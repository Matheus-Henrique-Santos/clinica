import { ApiTags } from '@nestjs/swagger';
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
import { PatientsService } from '../../services/patients/patients.service';
import { CreatePatientDto } from '../../dto/create-patient.dto';
import { UpdatePatientDto } from '../../dto/update-patient.dto';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../../shared/guards/clinic-membership.guard';

@ApiTags('Pacientes')
@Controller('clinics/:clinicId/patients')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard)
export class PatientsController {
  constructor(private patientsService: PatientsService) {}

  @Post()
  async create(
    @Param('clinicId') clinicId: string,
    @Body() dto: CreatePatientDto,
  ) {
    return this.patientsService.create(dto, clinicId);
  }

  @Get()
  async findAll(@Param('clinicId') clinicId: string) {
    return this.patientsService.findAllByClinic(clinicId);
  }

  @Get('search')
  async search(@Param('clinicId') clinicId: string, @Query('q') query: string) {
    return this.patientsService.search(clinicId, query);
  }

  @Get(':id')
  async findOne(@Param('clinicId') clinicId: string, @Param('id') id: string) {
    return this.patientsService.findById(id, clinicId);
  }

  @Put(':id')
  async update(
    @Param('clinicId') clinicId: string,
    @Param('id') id: string,
    @Body() dto: UpdatePatientDto,
  ) {
    return this.patientsService.update(id, dto, clinicId);
  }

  @Delete(':id')
  async delete(@Param('clinicId') clinicId: string, @Param('id') id: string) {
    return this.patientsService.delete(id, clinicId);
  }
}
