import { Controller, Post, Get, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ProfessionalsService } from '../../services/professionals/professionals.service';
import { CreateProfessionalDto } from '../../dto/create-professional.dto';
import { UpdateProfessionalDto } from '../../dto/update-professional.dto';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../../shared/guards/clinic-membership.guard';
import { CurrentUser } from '../../../../shared/decorators/current-user.decorator';

@Controller('clinics/:clinicId/professionals')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard)
export class ProfessionalsController {
  constructor(private professionalsService: ProfessionalsService) {}

  @Post()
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
  async update(
    @Param('clinicId') clinicId: string,
    @Param('id') id: string,
    @Body() dto: UpdateProfessionalDto,
  ) {
    return this.professionalsService.update(id, dto, clinicId);
  }

  @Delete(':id')
  async delete(@Param('clinicId') clinicId: string, @Param('id') id: string) {
    return this.professionalsService.delete(id, clinicId);
  }
}
