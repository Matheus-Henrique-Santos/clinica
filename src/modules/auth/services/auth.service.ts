import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { User, UserRole } from '../entities/user.entity';
import { LoginDto } from '../dto/login.dto';
import { RegisterDto } from '../dto/register.dto';
import type { JwtPayload } from '../../../shared/types/authenticated-user';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { DEFAULT_TIME_ZONE } from '../../../shared/time/local-format';

const INVALID_CREDENTIALS = 'Usuário/e-mail ou senha inválidos';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    private jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const existingUser = await this.usersRepository.findOne({
      where: { email: dto.email },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = this.usersRepository.create({
      ...dto,
      password: hashedPassword,
      role: UserRole.PATIENT,
    });

    await this.usersRepository.save(user);

    const result = withoutPassword(user);
    return {
      user: result,
      access_token: this.generateAccessToken(result),
    };
  }

  async login(dto: LoginDto) {
    const user = await this.findByLogin(dto.login ?? dto.email ?? '');

    if (!user) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    if (!user.isActive) {
      throw new UnauthorizedException('User account is disabled');
    }

    const result = withoutPassword(user);
    return {
      user: result,
      access_token: this.generateAccessToken(result),
      // The screens need the clinic's clock before the first date they show.
      timeZone: await this.timeZoneOf(user.clinicId),
    };
  }

  async validateUser(id: string): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or inactive');
    }

    return user;
  }

  /**
   * An "@" means e-mail (exact, as before); anything else is a username,
   * matched without case.
   */
  /** The clinic's zone; São Paulo for someone not yet in a clinic. */
  async timeZoneOf(clinicId: string | null): Promise<string> {
    if (!clinicId) return DEFAULT_TIME_ZONE;
    const clinic = await this.usersRepository.manager.findOne(Clinic, {
      where: { id: clinicId },
      select: { id: true, timeZone: true },
    });
    return clinic?.timeZone ?? DEFAULT_TIME_ZONE;
  }

  private findByLogin(login: string): Promise<User | null> {
    if (login === '') return Promise.resolve(null);
    if (login.includes('@')) {
      return this.usersRepository.findOne({ where: { email: login } });
    }
    return this.usersRepository
      .createQueryBuilder('user')
      .where('lower(user.username) = lower(:login)', { login })
      .getOne();
  }

  private generateAccessToken(user: Omit<User, 'password'>): string {
    const payload: JwtPayload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      clinicId: user.clinicId,
    };
    return this.jwtService.sign(payload);
  }
}

function withoutPassword(user: User): Omit<User, 'password'> {
  const { password: _password, ...rest } = user;
  return rest;
}
