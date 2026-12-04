import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '../../auth/entities/user.entity';
import { CurrentUser } from '../../../shared/decorators/current-user.decorator';
import { Roles } from '../../../shared/decorators/roles.decorator';
import { ClinicMembershipGuard } from '../../../shared/guards/clinic-membership.guard';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../../../shared/guards/roles.guard';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { PatientRecordService } from '../services/patient-record.service';

@Controller('clinics/:clinicId/patients/:patientId/record')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
export class PatientRecordController {
  constructor(private readonly records: PatientRecordService) {}

  @Get()
  @Roles(UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL)
  chart(
    @Param('clinicId') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.records.chart(clinicId, patientId, user);
  }

  /** LGPD access trail; the clinic owner answers for it. */
  @Get('access-log')
  @Roles(UserRole.CLINIC_OWNER)
  accessLog(
    @Param('clinicId') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    return this.records.accessLog(clinicId, patientId);
  }
}
