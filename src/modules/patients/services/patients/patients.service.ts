import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Patient } from '../../entities/patient.entity';
import { CreatePatientDto } from '../../dto/create-patient.dto';
import { UpdatePatientDto } from '../../dto/update-patient.dto';
import {
  Page,
  PageQuery,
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

  /** Active patients in name order, one page at a time. */
  async findAllByClinic(
    clinicId: string,
    page: PageQuery = {},
  ): Promise<Page<Patient>> {
    const [items, total] = await this.patientsRepository.findAndCount({
      where: { clinicId, isActive: true },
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
    Object.assign(patient, changes);
    return this.patientsRepository.save(patient);
  }

  async delete(id: string, clinicId: string) {
    const patient = await this.findById(id, clinicId);

    patient.isActive = false;
    return this.patientsRepository.save(patient);
  }

  /**
   * Up to 20 active patients whose full name, CPF or phone contains the text
   * (wildcards in it are taken literally). CPF and phone also match by digits,
   * so "123.456" finds "12345678900".
   */
  async search(clinicId: string, query = '') {
    const text = query.trim();
    if (!text) return [];

    const digits = text.replace(/\D/g, '');
    const qb = this.patientsRepository
      .createQueryBuilder('patient')
      .where('patient.clinicId = :clinicId', { clinicId })
      .andWhere('patient.isActive = true');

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
