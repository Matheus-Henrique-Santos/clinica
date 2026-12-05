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
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '../../auth/entities/user.entity';
import { CurrentUser } from '../../../shared/decorators/current-user.decorator';
import { Roles } from '../../../shared/decorators/roles.decorator';
import { ClinicMembershipGuard } from '../../../shared/guards/clinic-membership.guard';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../../../shared/guards/roles.guard';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { CreateClinicHolidayDto } from '../dto/create-clinic-holiday.dto';
import { HolidayRangeQuery } from '../dto/holiday-range.query';
import { UpdateClinicHolidayDto } from '../dto/update-clinic-holiday.dto';
import { ClinicHolidaysService } from '../services/clinic-holidays.service';
import { HolidayCalendarService } from '../services/holiday-calendar.service';

const MANAGERS = [UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST] as const;

@ApiTags('Feriados e bloqueios')
@Controller('clinics/:clinicId/holidays')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
export class HolidaysController {
  constructor(
    private readonly calendar: HolidayCalendarService,
    private readonly clinicHolidays: ClinicHolidaysService,
  ) {}

  /** National + clinic holidays day by day, flagged open/closed. */
  @Get()
  between(
    @Param('clinicId') clinicId: string,
    @Query() { from, to }: HolidayRangeQuery,
  ) {
    return this.calendar.between(clinicId, from, to);
  }

  @Get('custom')
  list(@Param('clinicId') clinicId: string) {
    return this.clinicHolidays.list(clinicId);
  }

  @Post('custom')
  @Roles(...MANAGERS)
  create(
    @Param('clinicId') clinicId: string,
    @Body() dto: CreateClinicHolidayDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicHolidays.create(clinicId, dto, user.id);
  }

  @Put('custom/:id')
  @Roles(...MANAGERS)
  update(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClinicHolidayDto,
  ) {
    return this.clinicHolidays.update(clinicId, id, dto);
  }

  @Delete('custom/:id')
  @Roles(...MANAGERS)
  @HttpCode(204)
  async remove(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.clinicHolidays.remove(clinicId, id);
  }
}
