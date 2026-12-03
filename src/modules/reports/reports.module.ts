import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { Patient } from '../patients/entities/patient.entity';
import { Professional } from '../professionals/entities/professional.entity';
import { ReportService } from './services/report.service';
import { ExcelExportService } from './services/excel-export.service';
import { PdfExportService } from './services/pdf-export.service';
import { ReportController } from './controllers/report.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Appointment, Patient, Professional]),
  ],
  providers: [ReportService, ExcelExportService, PdfExportService],
  controllers: [ReportController],
  exports: [ReportService],
})
export class ReportsModule {}
