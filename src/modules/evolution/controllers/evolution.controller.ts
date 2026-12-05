import { ApiTags } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '../../auth/entities/user.entity';
import { CurrentUser } from '../../../shared/decorators/current-user.decorator';
import { Roles } from '../../../shared/decorators/roles.decorator';
import { ClinicMembershipGuard } from '../../../shared/guards/clinic-membership.guard';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../../../shared/guards/roles.guard';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { RecordType } from '../domain/clinical-record';
import {
  CreateAddendumDto,
  CreateAssessmentDto,
  UpdateAssessmentDto,
} from '../dto/assessment.dto';
import {
  CreateEvolutionDto,
  UpdateEvolutionDto,
} from '../dto/create-evolution.dto';
import { ClinicalRecordsService } from '../services/clinical-records.service';
import { PatientRecordService } from '../services/patient-record.service';

/**
 * Health data: reception and patients have no access. Owners read (and
 * see the access log); writing requires a professional profile.
 */
const CLINICAL = [UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL] as const;

@ApiTags('Prontuário — evoluções')
@Controller('clinics/:clinicId/evolutions')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
@Roles(...CLINICAL)
export class EvolutionController {
  constructor(private readonly records: ClinicalRecordsService) {}

  @Post()
  create(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEvolutionDto,
  ) {
    return this.records.createEvolution(clinicId, user, dto);
  }

  @Get(':id')
  findOne(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.records.findOne(RecordType.EVOLUTION, clinicId, user, id);
  }

  @Put(':id')
  update(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEvolutionDto,
  ) {
    return this.records.update(RecordType.EVOLUTION, clinicId, user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.records.remove(RecordType.EVOLUTION, clinicId, user, id);
  }

  @Post(':id/sign')
  @HttpCode(200)
  sign(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.records.sign(RecordType.EVOLUTION, clinicId, user, id);
  }

  @Post(':id/addenda')
  addendum(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAddendumDto,
  ) {
    return this.records.addAddendum(
      RecordType.EVOLUTION,
      clinicId,
      user,
      id,
      dto,
    );
  }
}

@ApiTags('Prontuário — avaliações')
@Controller('clinics/:clinicId/assessments')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
@Roles(...CLINICAL)
export class AssessmentController {
  constructor(private readonly records: ClinicalRecordsService) {}

  @Post()
  create(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAssessmentDto,
  ) {
    return this.records.createAssessment(clinicId, user, dto);
  }

  @Get(':id')
  findOne(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.records.findOne(RecordType.ASSESSMENT, clinicId, user, id);
  }

  @Put(':id')
  update(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAssessmentDto,
  ) {
    return this.records.update(RecordType.ASSESSMENT, clinicId, user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.records.remove(RecordType.ASSESSMENT, clinicId, user, id);
  }

  @Post(':id/sign')
  @HttpCode(200)
  sign(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.records.sign(RecordType.ASSESSMENT, clinicId, user, id);
  }

  @Post(':id/addenda')
  addendum(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAddendumDto,
  ) {
    return this.records.addAddendum(
      RecordType.ASSESSMENT,
      clinicId,
      user,
      id,
      dto,
    );
  }
}

@ApiTags('Prontuário')
@Controller('clinics/:clinicId/patients/:patientId/record')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
@Roles(...CLINICAL)
export class PatientRecordController {
  constructor(private readonly record: PatientRecordService) {}

  @Get()
  timeline(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    return this.record.timeline(clinicId, user, patientId);
  }

  @Get('access-log')
  @Roles(UserRole.CLINIC_OWNER)
  accessLog(
    @Param('clinicId') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    return this.record.accessLog(clinicId, patientId);
  }
}
