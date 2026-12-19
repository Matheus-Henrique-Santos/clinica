import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  HttpCode,
  ParseUUIDPipe,
  Body,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { TempPasswordDto } from '../../../../shared/tenancy/temp-password.dto';
import { ProfessionalsService } from '../../services/professionals/professionals.service';
import { CreateProfessionalDto } from '../../dto/create-professional.dto';
import { UpdateProfessionalDto } from '../../dto/update-professional.dto';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../../shared/guards/clinic-membership.guard';
import { RolesGuard } from '../../../../shared/guards/roles.guard';
import { Roles } from '../../../../shared/decorators/roles.decorator';
import { UserRole } from '../../../auth/entities/user.entity';
import {
  PageQuery,
  TOTAL_COUNT_HEADER,
} from '../../../../shared/pagination/page.query';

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
  @ApiOkResponse({
    description: 'Uma página de profissionais ativos, mais recentes primeiro.',
    headers: {
      [TOTAL_COUNT_HEADER]: {
        description: 'Total de profissionais ativos da clínica',
        schema: { type: 'integer' },
      },
    },
  })
  async findAll(
    @Param('clinicId') clinicId: string,
    @Query() page: PageQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { items, total } = await this.professionalsService.findAllByClinic(
      clinicId,
      page,
    );
    res.setHeader(TOTAL_COUNT_HEADER, String(total));
    return items;
  }

  @Get(':id')
  async findOne(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.professionalsService.findById(id, clinicId);
  }

  @Put(':id')
  @Roles(UserRole.CLINIC_OWNER)
  async update(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProfessionalDto,
  ) {
    return this.professionalsService.update(id, dto, clinicId);
  }

  /** A new password for who lost theirs; the old one and open sessions stop working. */
  @Post(':id/password')
  @HttpCode(200)
  @Roles(UserRole.CLINIC_OWNER)
  resetPassword(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TempPasswordDto> {
    return this.professionalsService.resetPassword(id, clinicId);
  }

  @Delete(':id')
  @Roles(UserRole.CLINIC_OWNER)
  async delete(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.professionalsService.delete(id, clinicId);
  }
}
