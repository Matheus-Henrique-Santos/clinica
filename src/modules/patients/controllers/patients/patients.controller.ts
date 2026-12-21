import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  HttpCode,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { PatientsService } from '../../services/patients/patients.service';
import { CreatePatientDto } from '../../dto/create-patient.dto';
import { UpdatePatientDto } from '../../dto/update-patient.dto';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../../shared/guards/clinic-membership.guard';
import { RolesGuard } from '../../../../shared/guards/roles.guard';
import { Roles } from '../../../../shared/decorators/roles.decorator';
import { UserRole } from '../../../auth/entities/user.entity';
import { PatientListQuery } from '../../dto/patient-list.query';
import { TOTAL_COUNT_HEADER } from '../../../../shared/pagination/page.query';
import { PatientSearchQuery } from '../../dto/patient-search.query';

@ApiTags('Pacientes')
@Controller('clinics/:clinicId/patients')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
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
  @ApiOkResponse({
    description:
      'Uma página de pacientes, em ordem de nome: os ativos ou, com removed=true, os excluídos.',
    headers: {
      [TOTAL_COUNT_HEADER]: {
        description: 'Total de pacientes da lista pedida',
        schema: { type: 'integer' },
      },
    },
  })
  async findAll(
    @Param('clinicId') clinicId: string,
    @Query() page: PatientListQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { items, total } = await this.patientsService.findAllByClinic(
      clinicId,
      page,
    );
    res.setHeader(TOTAL_COUNT_HEADER, String(total));
    return items;
  }

  @Get('search')
  async search(
    @Param('clinicId') clinicId: string,
    @Query() query: PatientSearchQuery,
  ) {
    return this.patientsService.search(clinicId, query.q, query.removed);
  }

  @Get(':id')
  async findOne(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.findById(id, clinicId);
  }

  @Put(':id')
  async update(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePatientDto,
  ) {
    return this.patientsService.update(id, dto, clinicId);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @Roles(UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST)
  restore(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.restore(id, clinicId);
  }

  @Delete(':id')
  @Roles(UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST)
  async delete(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.delete(id, clinicId);
  }
}
