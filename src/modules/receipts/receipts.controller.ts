import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiProduces, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../shared/decorators/roles.decorator';
import { ClinicMembershipGuard } from '../../shared/guards/clinic-membership.guard';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../../shared/guards/roles.guard';
import { UserRole } from '../auth/entities/user.entity';
import { ReceiptsService } from './receipts.service';

@ApiTags('Agendamentos')
@Controller('clinics/:clinicId/appointments')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  /** Who handles money at the clinic: the owner and the reception. */
  @Get(':id/receipt')
  @Roles(UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST)
  @ApiProduces('application/pdf')
  @Header('Cache-Control', 'private, no-store')
  async receipt(
    @Param('clinicId') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    const { filename, pdf } = await this.receipts.issue(clinicId, id);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `attachment; filename="${filename}"`,
      length: pdf.length,
    });
  }
}
