import { ApiTags } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { UserRole } from '../../auth/entities/user.entity';
import { CurrentUser } from '../../../shared/decorators/current-user.decorator';
import { Roles } from '../../../shared/decorators/roles.decorator';
import { ClinicMembershipGuard } from '../../../shared/guards/clinic-membership.guard';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../../../shared/guards/roles.guard';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { AiUsageQuery, RecordAssistDto } from '../dto/record-assist.dto';
import { EvidenceDto } from '../dto/evidence.dto';
import { EvidenceService } from '../evidence/evidence.service';
import { PatientChatService } from '../chat/patient-chat.service';
import { ChatQuestionDto } from '../dto/chat.dto';
import { ParseUUIDPipe } from '@nestjs/common';
import { AiGatewayService } from '../services/ai-gateway.service';
import { RecordAssistantService } from '../services/record-assistant.service';
import { RetryAfterInterceptor } from './retry-after.interceptor';

@ApiTags('Assistente de IA')
@Controller('clinics/:clinicId/ai')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
@UseInterceptors(RetryAfterInterceptor)
export class AiController {
  constructor(
    private readonly assistant: RecordAssistantService,
    private readonly gateway: AiGatewayService,
    private readonly evidence: EvidenceService,
  ) {}

  /** Proposal for the SOAP editor; never saves anything. */
  @Post('record-assist')
  @HttpCode(200)
  @Roles(UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL)
  assist(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RecordAssistDto,
  ) {
    return this.assistant.assist(clinicId, user, dto);
  }

  /** PubMed search + summary that cites only the PMIDs returned. */
  @Post('evidence')
  @HttpCode(200)
  @Roles(UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL)
  findEvidence(
    @Param('clinicId') clinicId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: EvidenceDto,
  ) {
    return this.evidence.find(clinicId, user, dto);
  }

  /** Requests, tokens and estimated cost per feature (owner). */
  @Get('usage')
  @Roles(UserRole.CLINIC_OWNER)
  usage(@Param('clinicId') clinicId: string, @Query() query: AiUsageQuery) {
    return this.gateway.usage(clinicId, query.days ?? 30);
  }

  /**
   * Lets the web hide the assistant: `enabled` only when this installation
   * has a provider (`installed`) and the owner turned it on (`clinicConsent`).
   */
  @Get('status')
  status(@Param('clinicId') clinicId: string) {
    return this.gateway.status(clinicId);
  }
}

/** Per-professional conversation about one patient, grounded in the record. */
@ApiTags('Conversa sobre o paciente')
@Controller('clinics/:clinicId/patients/:patientId/chat')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
@Roles(UserRole.PROFESSIONAL, UserRole.CLINIC_OWNER)
@UseInterceptors(RetryAfterInterceptor)
export class PatientChatController {
  constructor(private readonly chat: PatientChatService) {}

  @Get()
  history(
    @Param('clinicId') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chat.history(clinicId, user, patientId);
  }

  @Post()
  ask(
    @Param('clinicId') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChatQuestionDto,
  ) {
    return this.chat.ask(clinicId, user, patientId, dto.question.trim());
  }
}
