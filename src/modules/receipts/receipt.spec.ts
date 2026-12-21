import PDFDocument from 'pdfkit';
import type { Appointment } from '../appointments/entities/appointment.entity';
import type { Clinic } from '../clinics/entities/clinic.entity';
import type { Patient } from '../patients/entities/patient.entity';
import type { Professional } from '../professionals/entities/professional.entity';
import { localReceiptPdf } from './local-receipt-pdf';
import { buildReceipt } from './receipt';
import { receiptHtml } from './receipt-html';

const source = () => ({
  appointment: {
    id: 'ab12cd34-0000-4000-8000-000000000000',
    // 22:30 of the 9th in São Paulo, already the 10th in UTC.
    startTime: new Date('2027-03-10T01:30:00Z'),
    value: 1234.5,
  } as Appointment,
  clinic: {
    name: 'Clínica <Movimento> & Cia',
    address: 'Rua das Flores, 10',
    phone: '(11) 4002-8922',
    email: '',
    timeZone: 'America/Sao_Paulo',
  } as Clinic,
  patient: {
    firstName: 'João',
    lastName: 'Araújo',
    cpf: '52998224725',
  } as Patient,
  professional: {
    firstName: 'Ana',
    lastName: 'Souza',
    specialty: 'Pilates',
    licenseNumber: 'CREFITO-3/123-F',
  } as Professional,
});
const now = new Date('2027-03-11T02:00:00Z');

const pages = (pdf: Buffer) =>
  (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

describe('buildReceipt', () => {
  it('says who paid, how much in words and when, on the clinic clock', () => {
    expect(buildReceipt(source(), now)).toEqual({
      number: 'AB12CD34',
      clinic: 'Clínica <Movimento> & Cia',
      contact: ['Rua das Flores, 10', '(11) 4002-8922'],
      amount: 'R$ 1.234,50',
      body: 'Recebemos de João Araújo, CPF 529.982.247-25, a importância de R$ 1.234,50 (mil, duzentos e trinta e quatro reais e cinquenta centavos), referente à sessão de Pilates realizada em 09/03/2027, às 22:30.',
      professional: 'Ana Souza',
      credentials: 'Pilates · CREFITO-3/123-F',
      issued: 'Emitido em 10/03/2027',
      filename: 'recibo-2027-03-09-AB12CD34.pdf',
    });
  });

  it('follows the zone of another clinic', () => {
    const manaus = source();
    manaus.clinic.timeZone = 'America/Manaus';
    expect(buildReceipt(manaus, now).body).toContain('09/03/2027, às 21:30');
  });

  it('leaves out what was not registered, or is not a CPF', () => {
    const bare = source();
    Object.assign(bare.patient, { cpf: '123', lastName: null });
    Object.assign(bare.professional, { licenseNumber: null });
    Object.assign(bare.clinic, { address: null, phone: null, email: null });
    const receipt = buildReceipt(bare, now);
    expect(receipt.body).toContain('Recebemos de João, a importância de');
    expect(receipt.credentials).toBe('Pilates');
    expect(receipt.contact).toEqual([]);
  });
});

describe('names from anywhere', () => {
  it('writes one code per letter and leaves emoji out', () => {
    const typed = source();
    Object.assign(typed.patient, {
      firstName: 'Joa\u0303o',
      lastName: ' Michał 👩‍⚕️🇧🇷 Dvořák ',
    });
    expect(buildReceipt(typed, now).body).toContain(
      'Recebemos de João Michał Dvořák, CPF',
    );
  });
});

describe('receiptHtml', () => {
  it('escapes names, so nobody writes markup into the document', () => {
    const typed = source();
    typed.patient.firstName = '<img src=x onerror=alert(1)>';
    const html = receiptHtml(buildReceipt(typed, now));
    expect(html).toContain('Clínica &lt;Movimento&gt; &amp; Cia');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img');
  });
});

describe('localReceiptPdf', () => {
  it('fits a usual receipt on one page', async () => {
    const pdf = await localReceiptPdf(buildReceipt(source(), now));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pages(pdf)).toBe(1);
  });

  it('prints every part of the receipt, in letters the PDF carries along', async () => {
    const written = jest.spyOn(PDFDocument.prototype, 'text');
    const receipt = buildReceipt(source(), now);
    const pdf = await localReceiptPdf(receipt);
    const texts = written.mock.calls.map(([text]) => text);
    written.mockRestore();

    expect(texts).toEqual(
      expect.arrayContaining([
        `nº ${receipt.number}`,
        receipt.clinic,
        ...receipt.contact,
        receipt.amount,
        receipt.body,
        receipt.issued,
        receipt.professional,
        receipt.credentials,
      ]),
    );
    const raw = pdf.toString('latin1');
    expect(raw).toMatch(/\/FontFile2/);
    expect(raw).not.toMatch(/Helvetica|WinAnsi/);
  });

  it('moves the signature to the next page when long names take the first', async () => {
    const long = source();
    long.clinic.name = 'Clínica de Reabilitação '.repeat(8);
    long.patient.lastName = 'de Albuquerque Cavalcanti '.repeat(24);
    const pdf = await localReceiptPdf(buildReceipt(long, now));
    expect(pages(pdf)).toBe(2);
  });
});
