import { ApiTags } from '@nestjs/swagger';
import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { ProfessionalsService } from '../../services/professionals/professionals.service';
import { CreateProfessionalDto } from '../../dto/create-professional.dto';
import { UpdateProfessionalDto } from '../../dto/update-professional.dto';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../../shared/guards/clinic-membership.guard';
import { RolesGuard } from '../../../../shared/guards/roles.guard';
import { Roles } from '../../../../shared/decorators/roles.decorator';
import { UserRole } from '../../../auth/entities/user.entity';

/**
 * Only the owner adds, edits or removes professionals: creating one hands
 * out a login with access to the patient records.
 */
@ApiTags('Profissionais')
@Controller('clinics/:clinicId/professionals')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
export class ProfessionalsController {
  constructor(private professionalsService: ProfessionalsService) {}

  @Post()
  @Roles(UserRole.CLINIC_OWNER)
  async create(
    @Param('clinicId') clinicId: string,
    @Body() dto: CreateProfessionalDto,
  ) {
    return this.professionalsService.create(dto, clinicId);
  }

  @Get()
  async findAll(@Param('clinicId') clinicId: string) {
    return this.professionalsService.findAllByClinic(clinicId);
  }

  @Get(':id')
  async findOne(@Param('clinicId') clinicId: string, @Param('id') id: string) {
    return this.professionalsService.findById(id, clinicId);
  }

  @Put(':id')
  @Roles(UserRole.CLINIC_OWNER)
  async update(
    @Param('clinicId') clinicId: string,
    @Param('id') id: string,
    @Body() dto: UpdateProfessionalDto,
  ) {
    return this.professionalsService.update(id, dto, clinicId);
  }

  @Delete(':id')
  @Roles(UserRole.CLINIC_OWNER)
  async delete(@Param('clinicId') clinicId: string, @Param('id') id: string) {
    return this.professionalsService.delete(id, clinicId);
  }
}
