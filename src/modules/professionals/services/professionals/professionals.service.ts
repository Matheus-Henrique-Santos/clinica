import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { Professional } from '../../entities/professional.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
import { CreateProfessionalDto } from '../../dto/create-professional.dto';
import { UpdateProfessionalDto } from '../../dto/update-professional.dto';

@Injectable()
export class ProfessionalsService {
  constructor(
    @InjectRepository(Professional)
    private professionalsRepository: Repository<Professional>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  async create(dto: CreateProfessionalDto, clinicId: string) {
    let userId = dto.userId;
    let tempPassword: string | undefined;

    if (!userId && dto.email) {
      const existingUser = await this.usersRepository.findOne({
        where: { email: dto.email },
      });

      if (existingUser) {
        userId = existingUser.id;
        await this.usersRepository.update(existingUser.id, {
          clinicId,
          ...(existingUser.role === UserRole.PATIENT
            ? { role: UserRole.PROFESSIONAL }
            : {}),
        });
      } else {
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
    }

    if (userId) {
      const existingProfile = await this.professionalsRepository.findOne({
        where: { userId, clinicId },
      });
      if (existingProfile) {
        throw new ConflictException(
          'Este usuário já é profissional nesta clínica',
        );
      }
      await this.usersRepository.update(userId, { clinicId });
    }

    const professional = this.professionalsRepository.create({
      ...dto,
      userId,
      clinicId,
      isActive: true,
    });

    const saved = await this.professionalsRepository.save(professional);

    return { ...saved, tempPassword };
  }

  async findAllByClinic(clinicId: string) {
    return this.professionalsRepository.find({
      where: { clinicId, isActive: true },
      order: { createdAt: 'DESC' },
    });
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
    return this.professionalsRepository.save(professional);
  }

  async delete(id: string, clinicId: string) {
    const professional = await this.findById(id, clinicId);

    professional.isActive = false;
    return this.professionalsRepository.save(professional);
  }

  async findByUserId(userId: string, clinicId: string) {
    return this.professionalsRepository.findOne({
      where: { userId, clinicId },
    });
  }
}
