import { ApiTags } from '@nestjs/swagger';
import { Controller, Get, Param, Query, UseGuards, Res } from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';
import { ReportService } from '../services/report.service';
import { ExcelExportService } from '../services/excel-export.service';
import { PdfExportService } from '../services/pdf-export.service';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { ClinicMembershipGuard } from '../../../shared/guards/clinic-membership.guard';
import { AppointmentStatus } from '../../appointments/entities/appointment.entity';

@ApiTags('Relatórios')
@Controller('clinics/:clinicId/reports')
@UseGuards(JwtAuthGuard, ClinicMembershipGuard)
export class ReportController {
  constructor(
    private reportService: ReportService,
    private excelExportService: ExcelExportService,
    private pdfExportService: PdfExportService,
  ) {}

  @Get('appointments/excel')
  async appointmentsExcel(
    @Param('clinicId') clinicId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('status') status?: AppointmentStatus,
    @Res() res?: ExpressResponse,
  ) {
    const report = await this.reportService.generateAppointmentsReport(
      clinicId,
      new Date(startDate),
      new Date(endDate),
      status,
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
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('status') status?: AppointmentStatus,
    @Res() res?: ExpressResponse,
  ) {
    const report = await this.reportService.generateAppointmentsReport(
      clinicId,
      new Date(startDate),
      new Date(endDate),
      status,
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
  async financialExcel(
    @Param('clinicId') clinicId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Res() res?: ExpressResponse,
  ) {
    const report = await this.reportService.generateFinancialReport(
      clinicId,
      new Date(startDate),
      new Date(endDate),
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
  async financialPdf(
    @Param('clinicId') clinicId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Res() res?: ExpressResponse,
  ) {
    const report = await this.reportService.generateFinancialReport(
      clinicId,
      new Date(startDate),
      new Date(endDate),
    );

    const buffer = await this.pdfExportService.generateFinancialReport(report);

    res!.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="financeiro_${new Date().getTime()}.pdf"`,
    });

    res!.send(buffer);
  }

  @Get('professionals/excel')
  async professionalsExcel(
    @Param('clinicId') clinicId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Res() res?: ExpressResponse,
  ) {
    const report = await this.reportService.generateProfessionalReport(
      clinicId,
      new Date(startDate),
      new Date(endDate),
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
  async professionalsPdf(
    @Param('clinicId') clinicId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Res() res?: ExpressResponse,
  ) {
    const report = await this.reportService.generateProfessionalReport(
      clinicId,
      new Date(startDate),
      new Date(endDate),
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
