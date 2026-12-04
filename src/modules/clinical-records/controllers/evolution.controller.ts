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
import { CreateAddendumDto } from '../dto/addendum.dto';
import { CreateEvolutionDto, UpdateEvolutionDto } from '../dto/evolution.dto';
import { ListEvolutionsQuery } from '../dto/list-evolutions.query';
import { EvolutionService } from '../services/evolution.service';

/**
 * SOAP session notes. Reception and patients have no access to the chart;
 * writes additionally require a professional profile (see the service).
 */
@Controller('clinics/:clinicId/evolutions')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
@Roles(UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL)
export class EvolutionController {
  constructor(private readonly evolutions: EvolutionService) {}

  @Post()
  create(
    @Param('clinicId') clinicId: string,
    @Body() dto: CreateEvolutionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolutions.create(clinicId, dto, user);
  }

  @Get()
  findAll(
    @Param('clinicId') clinicId: string,
    @Query() query: ListEvolutionsQuery,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolutions.findAll(clinicId, query, user);
  }

  @Get(':id')
  findOne(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolutions.findOne(clinicId, id, user);
  }

  @Put(':id')
  update(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEvolutionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolutions.update(clinicId, id, dto, user);
  }

  @Post(':id/sign')
  @HttpCode(200)
  sign(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolutions.sign(clinicId, id, user);
  }

  @Post(':id/addenda')
  addAddendum(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAddendumDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolutions.addAddendum(clinicId, id, dto.text, user);
  }

  /** Discards a draft; signed evolutions are permanent. */
  @Delete(':id')
  @HttpCode(204)
  discard(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolutions.discard(clinicId, id, user);
  }
}
