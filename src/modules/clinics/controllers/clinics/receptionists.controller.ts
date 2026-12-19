import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../../shared/decorators/roles.decorator';
import { ClinicMembershipGuard } from '../../../../shared/guards/clinic-membership.guard';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../shared/guards/roles.guard';
import { TempPasswordDto } from '../../../../shared/tenancy/temp-password.dto';
import { UserRole } from '../../../auth/entities/user.entity';
import { CreateReceptionistDto } from '../../dto/create-receptionist.dto';
import {
  NewReceptionistDto,
  ReceptionistDto,
} from '../../dto/receptionist.dto';
import { ReceptionistsService } from '../../services/clinics/receptionists.service';

/** Only the owner hands out, renews and takes back reception logins. */
@ApiTags('Recepção')
@Controller('clinics/:clinicId/receptionists')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
@Roles(UserRole.CLINIC_OWNER)
export class ReceptionistsController {
  constructor(private readonly receptionists: ReceptionistsService) {}

  @Get()
  list(@Param('clinicId') clinicId: string): Promise<ReceptionistDto[]> {
    return this.receptionists.list(clinicId);
  }

  @Post()
  create(
    @Param('clinicId') clinicId: string,
    @Body() dto: CreateReceptionistDto,
  ): Promise<NewReceptionistDto> {
    return this.receptionists.create(clinicId, dto);
  }

  @Post(':id/password')
  @HttpCode(200)
  resetPassword(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TempPasswordDto> {
    return this.receptionists.resetPassword(clinicId, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.receptionists.remove(clinicId, id);
  }
}
