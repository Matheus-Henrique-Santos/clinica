import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { appConfig } from '../../config';
import { PdfDriverName } from '../../config/env.validation';
import {
  Appointment,
  AppointmentStatus,
} from '../appointments/entities/appointment.entity';
import { Clinic } from '../clinics/entities/clinic.entity';
import { Patient } from '../patients/entities/patient.entity';
import { Professional } from '../professionals/entities/professional.entity';
import { DocForgeClient, DocForgeError } from './doc-forge.client';
import { localReceiptPdf } from './local-receipt-pdf';
import { buildReceipt, Receipt } from './receipt';
import { receiptHtml } from './receipt-html';

@Injectable()
export class ReceiptsService {
  private readonly logger = new Logger(ReceiptsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly docForge: DocForgeClient,
  ) {}

  /** The receipt of one finished session of the clinic, as a PDF. */
  async issue(
    clinicId: string,
    appointmentId: string,
  ): Promise<{ filename: string; pdf: Buffer }> {
    const receipt = await this.receiptOf(clinicId, appointmentId);
    return { filename: receipt.filename, pdf: await this.pdfOf(receipt) };
  }

  private async receiptOf(
    clinicId: string,
    appointmentId: string,
  ): Promise<Receipt> {
    const { manager } = this.dataSource;
    const appointment = await manager.findOneBy(Appointment, {
      id: appointmentId,
      clinicId,
    });
    if (!appointment) {
      throw new NotFoundException('Agendamento não encontrado');
    }
    if (appointment.status !== AppointmentStatus.COMPLETED) {
      throw new UnprocessableEntityException(
        'O recibo sai depois que a sessão é marcada como realizada.',
      );
    }
    if (!appointment.value) {
      throw new UnprocessableEntityException(
        'Informe o valor da sessão para emitir o recibo.',
      );
    }
    if (!appointment.patientId) {
      throw new UnprocessableEntityException(
        'Vincule o paciente à sessão para emitir o recibo.',
      );
    }

    // Whoever left the clinic since then still appears on the receipt.
    const [clinic, patient, professional] = await Promise.all([
      manager.findOneByOrFail(Clinic, { id: clinicId }),
      manager.findOneByOrFail(Patient, { id: appointment.patientId, clinicId }),
      manager.findOneByOrFail(Professional, {
        id: appointment.professionalId,
        clinicId,
      }),
    ]);
    return buildReceipt(
      { appointment, clinic, patient, professional },
      new Date(),
    );
  }

  private async pdfOf(receipt: Receipt): Promise<Buffer> {
    if (appConfig().pdf.driver === PdfDriverName.DocForge) {
      try {
        return await this.docForge.render(
          receiptHtml(receipt),
          receipt.filename,
        );
      } catch (error) {
        if (!(error instanceof DocForgeError)) throw error;
        this.logger.warn(
          `doc-forge não gerou o recibo ${receipt.number} (${error.message}); gerado aqui.`,
        );
      }
    }
    return localReceiptPdf(receipt);
  }
}
