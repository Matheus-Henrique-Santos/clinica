import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Professional } from '../../entities/professional.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
import { CreateProfessionalDto } from '../../dto/create-professional.dto';
import { UpdateProfessionalDto } from '../../dto/update-professional.dto';
import { StaffAccounts } from '../../../../shared/tenancy/staff-accounts.service';
import {
  Page,
  PageQuery,
  pageOptions,
} from '../../../../shared/pagination/page.query';

@Injectable()
export class ProfessionalsService {
  constructor(
    @InjectRepository(Professional)
    private professionalsRepository: Repository<Professional>,
    private accounts: StaffAccounts,
  ) {}

  async create(dto: CreateProfessionalDto, clinicId: string) {
    return this.professionalsRepository.manager.transaction(async (manager) => {
      const account = await this.findExistingAccount(manager, dto);
      const formerProfile = account
        ? await manager.findOne(Professional, {
            where: { userId: account.id, clinicId },
          })
        : null;
      if (formerProfile?.isActive && account?.clinicId === clinicId) {
        throw new ConflictException(
          'Este usuário já é profissional nesta clínica',
        );
      }

      const { user, tempPassword } = await this.accounts.join(
        manager,
        clinicId,
        UserRole.PROFESSIONAL,
        // Without an account to link, the DTO guarantees the e-mail.
        { ...dto, email: dto.email ?? '' },
        account,
      );

      // Someone who comes back gets the same profile, with the sessions and records already signed.
      const professional = formerProfile
        ? Object.assign(formerProfile, dto, { isActive: true })
        : manager.create(Professional, {
            ...dto,
            userId: user.id,
            clinicId,
            isActive: true,
          });
      const saved = await manager.save(professional);

      return { ...saved, tempPassword };
    });
  }

  /** Resolves the login referenced by `userId` (must exist) or by e-mail. */
  private async findExistingAccount(
    manager: EntityManager,
    dto: CreateProfessionalDto,
  ): Promise<User | null> {
    if (!dto.userId) {
      return this.accounts.findByEmail(manager, dto.email ?? '');
    }
    const user = await manager.findOne(User, { where: { id: dto.userId } });
    if (!user) {
      throw new UnprocessableEntityException('Usuário não encontrado');
    }
    return user;
  }

  /** The owner's own login is not touched: they know their password. */
  async resetPassword(id: string, clinicId: string) {
    const professional = await this.findById(id, clinicId);
    const access =
      professional.isActive && professional.userId
        ? await this.accounts.resetPassword(
            this.professionalsRepository.manager,
            {
              id: professional.userId,
              clinicId,
              role: UserRole.PROFESSIONAL,
            },
          )
        : null;
    if (!access) {
      throw new ConflictException(
        'Este profissional não tem um acesso próprio para gerar senha',
      );
    }
    return access;
  }

  /** Active professionals, newest first, one page at a time. */
  async findAllByClinic(
    clinicId: string,
    page: PageQuery = {},
  ): Promise<Page<Professional>> {
    const [items, total] = await this.professionalsRepository.findAndCount({
      where: { clinicId, isActive: true },
      order: { createdAt: 'DESC', id: 'ASC' },
      ...pageOptions(page),
    });
    return { items, total };
  }

  async findById(id: string, clinicId: string) {
    const professional = await this.professionalsRepository.findOne({
      where: { id, clinicId },
    });

    if (!professional) {
      throw new NotFoundException('Profissional não encontrado');
    }

    return professional;
  }

  async update(id: string, dto: UpdateProfessionalDto, clinicId: string) {
    const professional = await this.findById(id, clinicId);

    Object.assign(professional, dto);
    if (
      professional.workStartTime &&
      professional.workEndTime &&
      professional.workEndTime <= professional.workStartTime
    ) {
      throw new BadRequestException(
        'O fim do expediente deve ser após o início',
      );
    }
    // Only what came: a whole entity would undo a removal made meanwhile.
    // Read again: `save` answers null in the columns it was not given.
    await this.professionalsRepository.save({ ...dto, id: professional.id });
    return this.findById(id, clinicId);
  }

  /**
   * Removes the professional from the team and takes the login out of the clinic, which cuts the
   * access to patients and records at once, open sessions included (the guard reads the clinic
   * from the database). The owner who also sees patients only loses the professional profile.
   */
  async delete(id: string, clinicId: string) {
    const professional = await this.findById(id, clinicId);
    professional.isActive = false;

    return this.professionalsRepository.manager.transaction(async (manager) => {
      if (professional.userId) {
        await this.accounts.leave(manager, {
          id: professional.userId,
          clinicId,
          role: UserRole.PROFESSIONAL,
        });
      }
      return manager.save(professional);
    });
  }

  async findByUserId(userId: string, clinicId: string) {
    return this.professionalsRepository.findOne({
      where: { userId, clinicId },
    });
  }
}
