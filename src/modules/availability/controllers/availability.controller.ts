import { ApiTags } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseBoolPipe,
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
import {
  CreateAppointmentTypeDto,
  UpdateAppointmentTypeDto,
} from '../dto/appointment-type.dto';
import { AvailabilityQueryDto } from '../dto/availability.query';
import { CreateTimeOffDto, TimeOffRangeQuery } from '../dto/time-off.dto';
import { AppointmentTypesService } from '../services/appointment-types.service';
import { AvailabilityService } from '../services/availability.service';
import { TimeOffService } from '../services/time-off.service';

const MANAGERS = [UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST] as const;

/** Next free slots of a professional (skips closed days, time off, full slots). */
@ApiTags('Disponibilidade')
@Controller('clinics/:clinicId/availability')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard)
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get()
  search(
    @Param('clinicId') clinicId: string,
    @Query() query: AvailabilityQueryDto,
  ) {
    return this.availability.search(clinicId, query);
  }
}

@ApiTags('Tipos de atendimento')
@Controller('clinics/:clinicId/appointment-types')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
export class AppointmentTypesController {
  constructor(private readonly types: AppointmentTypesService) {}

  @Get()
  list(
    @Param('clinicId') clinicId: string,
    @Query('includeInactive', new ParseBoolPipe({ optional: true }))
    includeInactive?: boolean,
  ) {
    return this.types.list(clinicId, includeInactive);
  }

  @Post()
  @Roles(...MANAGERS)
  create(
    @Param('clinicId') clinicId: string,
    @Body() dto: CreateAppointmentTypeDto,
  ) {
    return this.types.create(clinicId, dto);
  }

  @Put(':id')
  @Roles(...MANAGERS)
  update(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentTypeDto,
  ) {
    return this.types.update(clinicId, id, dto);
  }
}

@ApiTags('Ausências')
@Controller('clinics/:clinicId/professionals/:professionalId/time-off')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard)
export class TimeOffController {
  constructor(private readonly timeOff: TimeOffService) {}

  @Get()
  list(
    @Param('clinicId') clinicId: string,
    @Param('professionalId', ParseUUIDPipe) professionalId: string,
    @Query() range: TimeOffRangeQuery,
  ) {
    return this.timeOff.list(clinicId, professionalId, range);
  }

  @Post()
  create(
    @Param('clinicId') clinicId: string,
    @Param('professionalId', ParseUUIDPipe) professionalId: string,
    @Body() dto: CreateTimeOffDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.timeOff.create(clinicId, professionalId, dto, user);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('clinicId') clinicId: string,
    @Param('professionalId', ParseUUIDPipe) professionalId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.timeOff.remove(clinicId, professionalId, id, user);
  }
}
