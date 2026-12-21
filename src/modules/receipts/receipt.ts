import { formatLocal } from '../../shared/time/local-format';
import { formatCell } from '../reports/report-data';
import type { Appointment } from '../appointments/entities/appointment.entity';
import type { Clinic } from '../clinics/entities/clinic.entity';
import type { Patient } from '../patients/entities/patient.entity';
import type { Professional } from '../professionals/entities/professional.entity';
import { amountInWords } from './amount-in-words';

/** What a receipt says, already as text: the local and the remote PDF print the same words. */
export interface Receipt {
  /** Taken from the session, so issuing again gives the same number. */
  number: string;
  clinic: string;
  /** Address, phone and e-mail of the clinic, whichever it has. */
  contact: string[];
  amount: string;
  body: string;
  professional: string;
  /** Specialty and professional registration. */
  credentials: string;
  issued: string;
  filename: string;
}

const NBSP = /[\u00a0\u202f]/g;
/** Emoji and their joiners: no text font has them. */
const PICTURES =
  /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200d|\ufe0f/gu;

/** One code per letter ("ã", never "a" + "~"), as fonts expect, and only letters. */
const printable = (text: string) =>
  text.normalize('NFC').replace(PICTURES, '').replace(/\s+/g, ' ').trim();

function formatCpf(cpf: string | null): string | null {
  const digits = (cpf ?? '').replace(/\D/g, '');
  return digits.length === 11
    ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
    : null;
}

export function buildReceipt(
  source: {
    appointment: Appointment;
    clinic: Clinic;
    patient: Patient;
    professional: Professional;
  },
  now: Date,
): Receipt {
  const { appointment, clinic, patient, professional } = source;
  const zone = clinic.timeZone;
  const value = appointment.value ?? 0;
  const day = formatLocal(appointment.startTime, zone, 'date');
  const time = formatLocal(appointment.startTime, zone, 'time');
  const name = (person: { firstName: string; lastName: string | null }) =>
    printable([person.firstName, person.lastName].filter(Boolean).join(' '));
  const cpf = formatCpf(patient.cpf);
  const number = appointment.id.slice(0, 8).toUpperCase();
  const amount = formatCell(value, true).replace(NBSP, ' ');

  return {
    number,
    clinic: printable(clinic.name),
    contact: [clinic.address, clinic.phone, clinic.email]
      .filter(Boolean)
      .map(printable),
    amount,
    body:
      `Recebemos de ${name(patient)}${cpf ? `, CPF ${cpf}` : ''}, a importância de ` +
      `${amount} (${amountInWords(value)}), referente à sessão de ` +
      `${printable(professional.specialty)} realizada em ${day}, às ${time}.`,
    professional: name(professional),
    credentials: [professional.specialty, professional.licenseNumber]
      .filter((text): text is string => !!text)
      .map(printable)
      .join(' · '),
    issued: `Emitido em ${formatLocal(now, zone, 'date')}`,
    // The day of the session and no name: file names end up in shared folders.
    filename: `recibo-${day.split('/').reverse().join('-')}-${number}.pdf`,
  };
}
