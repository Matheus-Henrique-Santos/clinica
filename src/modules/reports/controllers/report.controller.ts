import { ApiTags } from '@nestjs/swagger';
import { Controller, Get, Param, Query, UseGuards, Res } from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';
import { ReportService } from '../services/report.service';
import { ExcelExportService } from '../services/excel-export.service';
import { PdfExportService } from '../services/pdf-export.service';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../shared/guards/clinic-membership.guard';
import { RolesGuard } from '../../../shared/guards/roles.guard';
import { Roles } from '../../../shared/decorators/roles.decorator';
import { UserRole } from '../../auth/entities/user.entity';
import { ReportPeriodQuery, reportRange } from '../dto/report-period.query';

@ApiTags('Relatórios')
/**
 * Appointment reports are open to the whole staff. Revenue — the financial
 * report and billing per professional — is for the owner only.
 */
@Controller('clinics/:clinicId/reports')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard, RolesGuard)
export class ReportController {
  constructor(
    private reportService: ReportService,
    private excelExportService: ExcelExportService,
    private pdfExportService: PdfExportService,
  ) {}

  @Get('appointments/excel')
  async appointmentsExcel(
    @Param('clinicId') clinicId: string,
    @Query() period: ReportPeriodQuery,
    @Res() res?: ExpressResponse,
  ) {
    const range = reportRange(
      period,
      await this.reportService.clinicTimeZone(clinicId),
    );
    const report = await this.reportService.generateAppointmentsReport(
      clinicId,
      range.start,
      range.end,
      period.status,
    );

    const buffer =
      await this.excelExportService.generateAppointmentsReport(report);

    res!.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="agendamentos_${new Date().getTime()}.xlsx"`,
    });

    res!.send(buffer);
  }

  @Get('appointments/pdf')
  async appointmentsPdf(
    @Param('clinicId') clinicId: string,
    @Query() period: ReportPeriodQuery,
    @Res() res?: ExpressResponse,
  ) {
    const range = reportRange(
      period,
      await this.reportService.clinicTimeZone(clinicId),
    );
    const report = await this.reportService.generateAppointmentsReport(
      clinicId,
      range.start,
      range.end,
      period.status,
    );

    const buffer =
      await this.pdfExportService.generateAppointmentsReport(report);

    res!.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="agendamentos_${new Date().getTime()}.pdf"`,
    });

    res!.send(buffer);
  }

  @Get('financial/excel')
  @Roles(UserRole.CLINIC_OWNER)
  async financialExcel(
    @Param('clinicId') clinicId: string,
    @Query() period: ReportPeriodQuery,
    @Res() res?: ExpressResponse,
  ) {
    const range = reportRange(
      period,
      await this.reportService.clinicTimeZone(clinicId),
    );
    const report = await this.reportService.generateFinancialReport(
      clinicId,
      range.start,
      range.end,
    );

    const buffer =
      await this.excelExportService.generateFinancialReport(report);

    res!.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="financeiro_${new Date().getTime()}.xlsx"`,
    });

    res!.send(buffer);
  }

  @Get('financial/pdf')
  @Roles(UserRole.CLINIC_OWNER)
  async financialPdf(
    @Param('clinicId') clinicId: string,
    @Query() period: ReportPeriodQuery,
    @Res() res?: ExpressResponse,
  ) {
    const range = reportRange(
      period,
      await this.reportService.clinicTimeZone(clinicId),
    );
    const report = await this.reportService.generateFinancialReport(
      clinicId,
      range.start,
      range.end,
    );

    const buffer = await this.pdfExportService.generateFinancialReport(report);

    res!.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="financeiro_${new Date().getTime()}.pdf"`,
    });

    res!.send(buffer);
  }

  @Get('professionals/excel')
  @Roles(UserRole.CLINIC_OWNER)
  async professionalsExcel(
    @Param('clinicId') clinicId: string,
    @Query() period: ReportPeriodQuery,
    @Res() res?: ExpressResponse,
  ) {
    const range = reportRange(
      period,
      await this.reportService.clinicTimeZone(clinicId),
    );
    const report = await this.reportService.generateProfessionalReport(
      clinicId,
      range.start,
      range.end,
    );

    const buffer =
      await this.excelExportService.generateAppointmentsReport(report);

    res!.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="profissionais_${new Date().getTime()}.xlsx"`,
    });

    res!.send(buffer);
  }

  @Get('professionals/pdf')
  @Roles(UserRole.CLINIC_OWNER)
  async professionalsPdf(
    @Param('clinicId') clinicId: string,
    @Query() period: ReportPeriodQuery,
    @Res() res?: ExpressResponse,
  ) {
    const range = reportRange(
      period,
      await this.reportService.clinicTimeZone(clinicId),
    );
    const report = await this.reportService.generateProfessionalReport(
      clinicId,
      range.start,
      range.end,
    );

    const buffer =
      await this.pdfExportService.generateAppointmentsReport(report);

    res!.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="profissionais_${new Date().getTime()}.pdf"`,
    });

    res!.send(buffer);
  }
}
