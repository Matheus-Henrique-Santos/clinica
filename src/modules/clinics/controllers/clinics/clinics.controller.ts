import { Controller, Post, Get, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ClinicsService } from '../../services/clinics/clinics.service';
import { CreateClinicDto } from '../../dto/create-clinic.dto';
import { UpdateClinicDto } from '../../dto/update-clinic.dto';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { CurrentUser } from '../../../../shared/decorators/current-user.decorator';

@Controller('clinics')
@UseGuards(JwtAuthGuard)
export class ClinicsController {
  constructor(private clinicsService: ClinicsService) {}

  @Post()
  async create(@Body() dto: CreateClinicDto, @CurrentUser() user: any) {
    return this.clinicsService.create(dto, user.id);
  }

  @Get()
  async findAll(@CurrentUser() user: any) {
    return this.clinicsService.findAll(user.id);
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.clinicsService.findById(id, user.id);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateClinicDto,
    @CurrentUser() user: any,
  ) {
    return this.clinicsService.update(id, dto, user.id);
  }

  @Delete(':id')
  async delete(@Param('id') id: string, @CurrentUser() user: any) {
    return this.clinicsService.delete(id, user.id);
  }

  @Get(':id/stats')
  async getStats(@Param('id') id: string, @CurrentUser() user: any) {
    return this.clinicsService.getStats(id, user.id);
  }
}
