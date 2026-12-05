import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  FindOptionsWhere,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { Professional } from '../../professionals/entities/professional.entity';
import { UserRole } from '../../auth/entities/user.entity';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import {
  contentHash,
  isVisibleTo,
  missingForSignature,
  RecordStatus,
  refuseWrite,
} from '../domain/signature';
import { ClinicalAddendum } from '../entities/clinical-addendum.entity';
import {
  ClinicalAccessAction,
  ClinicalAccessLog,
  ClinicalRecordType,
} from '../entities/clinical-access-log.entity';
import { SignableRecord } from '../entities/signable-record';

/** Describes one kind of signable record to the shared workflow. */
export interface RecordSpec<T extends SignableRecord> {
  target: new () => T;
  recordType: ClinicalRecordType;
  /** Column of `clinical_addenda` that points at this kind of record. */
  addendumKey: 'evolutionId' | 'assessmentId';
  contentFields: readonly (keyof T & string)[];
  requiredToSign: readonly (keyof T & string)[];
  /** Field names as the professional sees them, for validation messages. */
  labels: Partial<Record<keyof T & string, string>>;
}

/** `legacy`: written before signatures existed, so there is nothing to verify. */
export type Integrity = 'unsigned' | 'verified' | 'mismatch' | 'legacy';
export type WithIntegrity<T> = T & { integrity: Integrity };

interface AccessEntry {
  patientId: string | null;
  recordType: ClinicalRecordType;
  recordId: string | null;
  action: ClinicalAccessAction;
}

const REFUSALS = {
  not_author: () =>
    new ForbiddenException('Só quem escreveu o rascunho pode alterá-lo'),
  frozen: () =>
    new ConflictException(
      'Registro assinado não pode ser alterado; registre um adendo',
    ),
  not_signed: () =>
    new ConflictException(
      'O rascunho ainda pode ser editado; adendos são para registros assinados',
    ),
};

/**
 * Draft → signed lifecycle shared by assessments and evolutions, with the
 * access trail written in the same transaction as each change.
 */
@Injectable()
export class ClinicalRecordWorkflow {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Professional)
    private readonly professionals: Repository<Professional>,
    @InjectRepository(ClinicalAccessLog)
    private readonly accessLogs: Repository<ClinicalAccessLog>,
  ) {}

  /**
   * The professional profile of the user in this clinic. Health records are
   * written by professionals only, whatever the user's role.
   */
  async authorOf(
    user: AuthenticatedUser,
    clinicId: string,
  ): Promise<Professional> {
    const professional = await this.professionals.findOne({
      where: { userId: user.id, clinicId, isActive: true },
    });
    if (!professional) {
      throw new ForbiddenException(
        'Só profissionais da clínica registram no prontuário',
      );
    }
    return professional;
  }

  /**
   * Professionals read the chart only while their profile in the clinic is
   * active: removing a professional must cut their access even though the
   * user account (and its role) stays.
   */
  async assertReader(user: AuthenticatedUser, clinicId: string): Promise<void> {
    if (user.role !== UserRole.PROFESSIONAL) {
      return;
    }
    const active = await this.professionals.exists({
      where: { userId: user.id, clinicId, isActive: true },
    });
    if (!active) {
      throw new ForbiddenException(
        'Seu cadastro de profissional nesta clínica está inativo',
      );
    }
  }

  async log(
    user: AuthenticatedUser,
    clinicId: string,
    entry: AccessEntry,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager
      ? manager.getRepository(ClinicalAccessLog)
      : this.accessLogs;
    await repository.insert({ clinicId, userId: user.id, ...entry });
  }

  async logMany(
    user: AuthenticatedUser,
    clinicId: string,
    entries: AccessEntry[],
  ): Promise<void> {
    if (entries.length > 0) {
      await this.accessLogs.insert(
        entries.map((entry) => ({ clinicId, userId: user.id, ...entry })),
      );
    }
  }

  /**
   * Visible records only, with addenda oldest first. `filter` adds
   * conditions and the ordering; with `limit` the parent ids are paged
   * first so the join never cuts a record's addenda.
   */
  async findVisible<T extends SignableRecord>(
    spec: RecordSpec<T>,
    clinicId: string,
    user: AuthenticatedUser,
    filter: (qb: SelectQueryBuilder<T>) => void,
    limit?: number,
  ): Promise<T[]> {
    await this.assertReader(user, clinicId);
    const base = () => {
      const qb = this.dataSource
        .getRepository(spec.target)
        .createQueryBuilder('record')
        .where('record.clinicId = :clinicId', { clinicId })
        .andWhere('record.isActive = true')
        .andWhere(
          '(record.status = :signed OR record.legacy OR record.authorUserId = :userId)',
          { signed: RecordStatus.SIGNED, userId: user.id },
        );
      filter(qb);
      return qb;
    };

    const qb = base().leftJoinAndSelect('record.addenda', 'addendum');
    if (limit !== undefined) {
      const ids = (
        await base()
          .select('record.id', 'id')
          .limit(limit)
          .getRawMany<{ id: string }>()
      ).map((row) => row.id);
      if (ids.length === 0) {
        return [];
      }
      qb.andWhere('record.id IN (:...ids)', { ids });
    }
    return qb.addOrderBy('addendum.createdAt', 'ASC').getMany();
  }

  async findOneVisible<T extends SignableRecord>(
    spec: RecordSpec<T>,
    clinicId: string,
    id: string,
    user: AuthenticatedUser,
  ): Promise<T> {
    const [record] = await this.findVisible(spec, clinicId, user, (qb) =>
      qb.andWhere('record.id = :id', { id }),
    );
    if (!record) {
      throw new NotFoundException('Registro não encontrado');
    }
    return record;
  }

  async update<T extends SignableRecord>(
    spec: RecordSpec<T>,
    clinicId: string,
    id: string,
    user: AuthenticatedUser,
    changes: Partial<T>,
  ): Promise<T> {
    const saved = await this.dataSource.transaction(async (manager) => {
      const record = await this.lock(manager, spec, clinicId, id, user, 'edit');
      Object.assign(record, changes);
      await manager.save(record);
      await this.log(
        user,
        clinicId,
        this.entry(spec, record, 'update'),
        manager,
      );
      return record;
    });
    return this.findOneVisible(spec, clinicId, saved.id, user);
  }

  async sign<T extends SignableRecord>(
    spec: RecordSpec<T>,
    clinicId: string,
    id: string,
    user: AuthenticatedUser,
  ): Promise<T> {
    await this.dataSource.transaction(async (manager) => {
      const record = await this.lock(manager, spec, clinicId, id, user, 'edit');
      const content = record;

      const missing = missingForSignature(content, spec.requiredToSign);
      if (missing.length > 0) {
        throw new UnprocessableEntityException({
          message: `Preencha antes de assinar: ${missing
            .map((field) => spec.labels[field] ?? field)
            .join(', ')}`,
          missing,
        });
      }

      record.status = RecordStatus.SIGNED;
      record.signedAt = new Date();
      record.signedByUserId = user.id;
      record.contentHash = contentHash(content, spec.contentFields);
      await manager.save(record);
      await this.log(user, clinicId, this.entry(spec, record, 'sign'), manager);
    });
    return this.findOneVisible(spec, clinicId, id, user);
  }

  async discard<T extends SignableRecord>(
    spec: RecordSpec<T>,
    clinicId: string,
    id: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const record = await this.lock(manager, spec, clinicId, id, user, 'edit');
      record.isActive = false;
      await manager.save(record);
      await this.log(
        user,
        clinicId,
        this.entry(spec, record, 'discard'),
        manager,
      );
    });
  }

  async addAddendum<T extends SignableRecord>(
    spec: RecordSpec<T>,
    clinicId: string,
    id: string,
    user: AuthenticatedUser,
    text: string,
  ): Promise<ClinicalAddendum> {
    const author = await this.authorOf(user, clinicId);

    return this.dataSource.transaction(async (manager) => {
      const record = await this.lock(
        manager,
        spec,
        clinicId,
        id,
        user,
        'addendum',
      );
      const addendum = manager.create(ClinicalAddendum, {
        clinicId,
        evolutionId: null,
        assessmentId: null,
        [spec.addendumKey]: record.id,
        authorUserId: user.id,
        authorName: `${author.firstName} ${author.lastName}`.trim(),
        text: text.trim(),
      });
      await manager.save(addendum);
      await this.log(
        user,
        clinicId,
        this.entry(spec, record, 'addendum'),
        manager,
      );
      return addendum;
    });
  }

  /** Recomputes the signature hash so tampering at the database shows. */
  withIntegrity<T extends SignableRecord>(
    spec: RecordSpec<T>,
    record: T,
  ): WithIntegrity<T> {
    let integrity: Integrity = record.legacy ? 'legacy' : 'unsigned';
    if (record.status === RecordStatus.SIGNED) {
      const hash = contentHash(record, spec.contentFields);
      integrity = hash === record.contentHash ? 'verified' : 'mismatch';
    }
    return Object.assign(record, { integrity });
  }

  entry<T extends SignableRecord>(
    spec: RecordSpec<T>,
    record: T,
    action: `${ClinicalAccessAction}`,
  ): AccessEntry {
    return {
      patientId: record.patientId,
      recordType: spec.recordType,
      recordId: record.id,
      action: action as ClinicalAccessAction,
    };
  }

  /** Row lock first, then the visibility and authorship rules. */
  private async lock<T extends SignableRecord>(
    manager: EntityManager,
    spec: RecordSpec<T>,
    clinicId: string,
    id: string,
    user: AuthenticatedUser,
    intent: 'edit' | 'addendum',
  ): Promise<T> {
    const record = await manager.findOne(spec.target, {
      where: { id, clinicId, isActive: true } as FindOptionsWhere<T>,
      lock: { mode: 'pessimistic_write' },
    });
    if (!record || !isVisibleTo(record, user.id)) {
      throw new NotFoundException('Registro não encontrado');
    }
    const refusal = refuseWrite(record, user.id, intent);
    if (refusal) {
      throw REFUSALS[refusal]();
    }
    return record;
  }
}
