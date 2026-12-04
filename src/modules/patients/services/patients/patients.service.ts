import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { Patient } from '../../entities/patient.entity';
import { User } from '../../../auth/entities/user.entity';
import { CreatePatientDto } from '../../dto/create-patient.dto';
import { UpdatePatientDto } from '../../dto/update-patient.dto';

@Injectable()
export class PatientsService {
  constructor(
    @InjectRepository(Patient)
    private patientsRepository: Repository<Patient>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  async create(dto: CreatePatientDto, clinicId: string) {
    let userId = dto.userId;
    let tempPassword: string | undefined;

    if (!userId && dto.email) {
      const existingUser = await this.usersRepository.findOne({
        where: { email: dto.email },
      });

      if (existingUser) {
        userId = existingUser.id;
        await this.usersRepository.update(existingUser.id, { clinicId });
      } else {
        tempPassword = randomBytes(6).toString('hex');
        const newUser = this.usersRepository.create({
          email: dto.email,
          password: await bcrypt.hash(tempPassword, 10),
          firstName: dto.firstName,
          lastName: dto.lastName || '',
          clinicId,
        });
        const savedUser = await this.usersRepository.save(newUser);
        userId = savedUser.id;
      }
    }

    if (userId) {
      const existingProfile = await this.patientsRepository.findOne({
        where: { userId, clinicId },
      });
      if (existingProfile) {
        throw new ConflictException('Este usuário já é paciente nesta clínica');
      }
      await this.usersRepository.update(userId, { clinicId });
    }

    const patient = this.patientsRepository.create({
      ...dto,
      userId,
      clinicId,
      isActive: true,
    });

    const saved = await this.patientsRepository.save(patient);

    return { ...saved, tempPassword };
  }

  async findAllByClinic(clinicId: string) {
    return this.patientsRepository.find({
      where: { clinicId, isActive: true },
      order: { firstName: 'ASC' },
    });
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

    Object.assign(patient, dto);
    return this.patientsRepository.save(patient);
  }

  async delete(id: string, clinicId: string) {
    const patient = await this.findById(id, clinicId);

    patient.isActive = false;
    return this.patientsRepository.save(patient);
  }

  async search(clinicId: string, query: string) {
    return this.patientsRepository
      .createQueryBuilder('patient')
      .where('patient.clinicId = :clinicId', { clinicId })
      .andWhere('patient.isActive = true')
      .andWhere(
        '(patient.firstName ILIKE :query OR patient.lastName ILIKE :query OR patient.cpf ILIKE :query)',
        { query: `%${query}%` },
      )
      .limit(20)
      .getMany();
  }
}
