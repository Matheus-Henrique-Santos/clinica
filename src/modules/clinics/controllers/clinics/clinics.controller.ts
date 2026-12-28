import { ApiTags } from '@nestjs/swagger';
import {
  Controller,
  Post,
  Get,
  Put,
  Body,
  Param,
  UseGuards,
  HttpCode,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ClinicsService } from '../../services/clinics/clinics.service';
import { CreateClinicDto } from '../../dto/create-clinic.dto';
import { UpdateClinicDto } from '../../dto/update-clinic.dto';
import { CloseClinicDto } from '../../dto/close-clinic.dto';
import { ClinicCloseThrottlerGuard } from '../../../auth/guards/login-throttler.guard';
import { JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { CurrentUser } from '../../../../shared/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../../shared/types/authenticated-user';

@ApiTags('Clínicas')
@Controller('clinics')
@UseGuards(JwtAuthGuard)
export class ClinicsController {
  constructor(private clinicsService: ClinicsService) {}

  @Post()
  async create(
    @Body() dto: CreateClinicDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicsService.create(dto, user);
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.clinicsService.findAll(user.id);
  }

  /** For someone without a clinic: the ones closed in the last 30 days they owned or worked in. */
  @Get('closed')
  async closed(@CurrentUser() user: AuthenticatedUser) {
    return this.clinicsService.closedNotices(user);
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicsService.findById(id, user);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateClinicDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicsService.update(id, dto, user);
  }

  /**
   * Only who opened it, typing its name and their password. Refused (409)
   * while there are appointments ahead. Reopening is possible for 30 days.
   */
  @Post(':id/close')
  @HttpCode(200)
  @UseGuards(ClinicCloseThrottlerGuard)
  async close(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloseClinicDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicsService.close(id, user.id, dto);
  }

  /** Within 30 days of closing; the team that has not gone elsewhere gets its access back. */
  @Post(':id/reopen')
  @HttpCode(200)
  async reopen(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicsService.reopen(id, user);
  }

  @Get(':id/stats')
  async getStats(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicsService.getStats(id, user);
  }
}
