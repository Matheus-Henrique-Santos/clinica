import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { Professional } from '../../entities/professional.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
import { CreateProfessionalDto } from '../../dto/create-professional.dto';
import { UpdateProfessionalDto } from '../../dto/update-professional.dto';
import { assertAccountLinkable } from '../../../../shared/tenancy/account-linking';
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
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  async create(dto: CreateProfessionalDto, clinicId: string) {
    let userId: string | undefined;
    let tempPassword: string | undefined;
    let formerProfile: Professional | null = null;

    const existingUser = await this.findExistingAccount(dto);

    if (existingUser) {
      assertAccountLinkable(existingUser, clinicId);

      const existingProfile = await this.professionalsRepository.findOne({
        where: { userId: existingUser.id, clinicId },
      });
      if (existingProfile?.isActive) {
        throw new ConflictException(
          'Este usuário já é profissional nesta clínica',
        );
      }

      formerProfile = existingProfile;
      userId = existingUser.id;
      await this.usersRepository.update(existingUser.id, {
        clinicId,
        ...(existingUser.role === UserRole.PATIENT
          ? { role: UserRole.PROFESSIONAL }
          : {}),
      });
    } else if (dto.email) {
      tempPassword = randomBytes(6).toString('hex');
      const newUser = this.usersRepository.create({
        email: dto.email,
        password: await bcrypt.hash(tempPassword, 10),
        firstName: dto.firstName,
        lastName: dto.lastName,
        role: UserRole.PROFESSIONAL,
        clinicId,
      });
      const savedUser = await this.usersRepository.save(newUser);
      userId = savedUser.id;
    }

    // Someone who comes back gets the same profile, with the sessions and records already signed.
    const professional = formerProfile
      ? Object.assign(formerProfile, dto, { isActive: true })
      : this.professionalsRepository.create({
          ...dto,
          userId,
          clinicId,
          isActive: true,
        });

    const saved = await this.professionalsRepository.save(professional);

    return { ...saved, tempPassword };
  }

  /** Resolves the login referenced by `userId` (must exist) or by e-mail. */
  private async findExistingAccount(
    dto: CreateProfessionalDto,
  ): Promise<User | null> {
    if (dto.userId) {
      const user = await this.usersRepository.findOne({
        where: { id: dto.userId },
      });
      if (!user) {
        throw new UnprocessableEntityException('Usuário não encontrado');
      }
      return user;
    }

    return dto.email
      ? this.usersRepository.findOne({ where: { email: dto.email } })
      : null;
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
    return this.professionalsRepository.save(professional);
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
        await manager.update(
          User,
          { id: professional.userId, clinicId, role: UserRole.PROFESSIONAL },
          { clinicId: null as unknown as string },
        );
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
