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
import { CreateAddendumDto } from '../dto/addendum.dto';
import {
  CreateAssessmentDto,
  UpdateAssessmentDto,
} from '../dto/assessment.dto';
import { AssessmentService } from '../services/assessment.service';

/** Anamnesis and assessments (initial and re-assessments). */
@Controller('clinics/:clinicId')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
@Roles(UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL)
export class AssessmentController {
  constructor(private readonly assessments: AssessmentService) {}

  @Post('patients/:patientId/assessments')
  create(
    @Param('clinicId') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() dto: CreateAssessmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessments.create(clinicId, patientId, dto, user);
  }

  @Get('patients/:patientId/assessments')
  findForPatient(
    @Param('clinicId') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessments.findForPatient(clinicId, patientId, user);
  }

  @Get('assessments/:id')
  findOne(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessments.findOne(clinicId, id, user);
  }

  @Put('assessments/:id')
  update(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAssessmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessments.update(clinicId, id, dto, user);
  }

  @Post('assessments/:id/sign')
  @HttpCode(200)
  sign(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessments.sign(clinicId, id, user);
  }

  @Post('assessments/:id/addenda')
  addAddendum(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAddendumDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessments.addAddendum(clinicId, id, dto.text, user);
  }

  @Delete('assessments/:id')
  @HttpCode(204)
  discard(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessments.discard(clinicId, id, user);
  }
}
