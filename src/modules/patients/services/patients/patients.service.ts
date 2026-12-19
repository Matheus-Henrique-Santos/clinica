import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { Patient } from '../../entities/patient.entity';
import { CreatePatientDto } from '../../dto/create-patient.dto';
import { UpdatePatientDto } from '../../dto/update-patient.dto';
import { Appointment } from '../../../appointments/entities/appointment.entity';
import { ACTIVE_STATUSES } from '../../../availability/services/availability.service';
import { PatientListQuery } from '../../dto/patient-list.query';
import {
  Page,
  likePattern,
  pageOptions,
} from '../../../../shared/pagination/page.query';

const ACCENTED = 'áàâãäéèêëíìîïóòôõöúùûüçñ';
const PLAIN = 'aaaaaeeeeiiiiooooouuuucn';

/** Same folding as the SQL translate() above, for the search text. */
export function foldAccents(text: string): string {
  const map = new Map([...ACCENTED].map((c, i) => [c, PLAIN[i]]));
  return [...text.toLowerCase()].map((c) => map.get(c) ?? c).join('');
}

@Injectable()
export class PatientsService {
  constructor(
    @InjectRepository(Patient)
    private patientsRepository: Repository<Patient>,
  ) {}

  /**
   * The e-mail is only for reminders: patients have no area of their own, so
   * no login is created. It may repeat, as in a mother and her child.
   */
  async create(dto: CreatePatientDto, clinicId: string) {
    return this.patientsRepository.save(
      this.patientsRepository.create({ ...dto, clinicId, isActive: true }),
    );
  }

  /** Active (or removed) patients in name order, one page at a time. */
  async findAllByClinic(
    clinicId: string,
    page: PatientListQuery = {},
  ): Promise<Page<Patient>> {
    const [items, total] = await this.patientsRepository.findAndCount({
      where: { clinicId, isActive: !page.removed },
      order: { firstName: 'ASC', lastName: 'ASC', id: 'ASC' },
      ...pageOptions(page),
    });
    return { items, total };
  }

  async findById(id: string, clinicId: string) {
    const patient = await this.patientsRepository.findOne({
      where: { id, clinicId },
    });

    if (!patient) {
      throw new NotFoundException('Paciente não encontrado');
    }

    return patient;
  }

  async update(id: string, dto: UpdatePatientDto, clinicId: string) {
    const patient = await this.findById(id, clinicId);

    // Fields left out of the request arrive as undefined: they keep the stored
    // value (null, sent on purpose, clears a nullable field).
    const changes = Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    );
    // Only what came: a whole entity would undo a removal made meanwhile.
    // Read again: `save` answers null in the columns it was not given.
    await this.patientsRepository.save({ ...changes, id: patient.id });
    return this.findById(id, clinicId);
  }

  /**
   * Takes the patient off the lists; the record and the history stay. With
   * appointments ahead it is refused: they would go on holding the agenda,
   * and the patient would neither be told nor reminded.
   */
  async delete(id: string, clinicId: string) {
    return this.patientsRepository.manager.transaction(async (manager) => {
      // Waits for a booking in progress, which holds the same row, and counts it.
      const patient = await manager.findOne(Patient, {
        where: { id, clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!patient) {
        throw new NotFoundException('Paciente não encontrado');
      }
      const ahead = await manager.count(Appointment, {
        where: {
          clinicId,
          patientId: id,
          status: In(ACTIVE_STATUSES),
          endTime: MoreThan(new Date()),
        },
      });
      if (ahead > 0) {
        throw new ConflictException(
          ahead === 1
            ? 'Este paciente tem 1 consulta marcada. Cancele antes de excluir.'
            : `Este paciente tem ${ahead} consultas marcadas. Cancele antes de excluir.`,
        );
      }

      patient.isActive = false;
      return manager.save(patient);
    });
  }

  /** Back to the lists, with the same record. */
  async restore(id: string, clinicId: string) {
    const patient = await this.findById(id, clinicId);
    patient.isActive = true;
    return this.patientsRepository.save(patient);
  }

  /**
   * Up to 20 active (or removed) patients whose full name, CPF or phone contains the text
   * (wildcards in it are taken literally). CPF and phone also match by digits,
   * so "123.456" finds "12345678900".
   */
  async search(clinicId: string, query = '', removed = false) {
    const text = query.trim();
    if (!text) return [];

    const digits = text.replace(/\D/g, '');
    const qb = this.patientsRepository
      .createQueryBuilder('patient')
      .where('patient.clinicId = :clinicId', { clinicId })
      .andWhere('patient.isActive = :isActive', { isActive: !removed });

    // Accent- and case-insensitive name match without the unaccent extension:
    // accents (either case) are folded first, so lower() only ever sees ASCII
    // letters and the match no longer depends on the database's LC_CTYPE.
    const conditions = [
      `lower(translate(CONCAT_WS(' ', patient.firstName, patient.lastName), '${ACCENTED}${ACCENTED.toUpperCase()}', '${PLAIN}${PLAIN}')) LIKE :folded`,
      'patient.cpf ILIKE :text',
      'patient.phone ILIKE :text',
    ];
    if (digits) {
      conditions.push(
        "regexp_replace(COALESCE(patient.cpf, ''), '\\D', '', 'g') LIKE :digits",
        "regexp_replace(COALESCE(patient.phone, ''), '\\D', '', 'g') LIKE :digits",
      );
    }

    return qb
      .andWhere(`(${conditions.join(' OR ')})`, {
        text: likePattern(text),
        folded: likePattern(foldAccents(text)),
        digits: likePattern(digits),
      })
      .orderBy('patient.firstName', 'ASC')
      .addOrderBy('patient.lastName', 'ASC')
      .limit(20)
      .getMany();
  }
}
