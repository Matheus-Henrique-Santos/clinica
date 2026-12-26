import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  UnprocessableEntityException,
  HttpStatus,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { User, UserRole } from '../entities/user.entity';
import { LoginDto } from '../dto/login.dto';
import { RegisterDto } from '../dto/register.dto';
import { ChangePasswordDto } from '../dto/change-password.dto';
import type { JwtPayload } from '../../../shared/types/authenticated-user';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { isUniqueViolation } from '../../../shared/database/unique-violation';
import { StaffAccounts } from '../../../shared/tenancy/staff-accounts.service';
import { DEFAULT_TIME_ZONE } from '../../../shared/time/local-format';

const INVALID_CREDENTIALS = 'Usuário/e-mail ou senha inválidos';

const emailTaken = () =>
  new ConflictException('Já existe uma conta com este e-mail');

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    private jwtService: JwtService,
    private accounts: StaffAccounts,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    if (await this.findByLogin(email)) {
      throw emailTaken();
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = this.usersRepository.create({
      ...dto,
      email,
      password: hashedPassword,
      role: UserRole.PATIENT,
    });

    await this.usersRepository.save(user).catch((error: unknown) => {
      // Signed up twice at the same time.
      throw isUniqueViolation(error) ? emailTaken() : error;
    });

    const result = withoutPassword(user);
    return {
      user: result,
      access_token: this.generateAccessToken(user),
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
      throw new UnauthorizedException('Esta conta está desativada');
    }

    const result = withoutPassword(user);
    return {
      user: result,
      access_token: this.generateAccessToken(user),
      // The screens need the clinic's clock before the first date they show.
      timeZone: await this.timeZoneOf(user.clinicId),
    };
  }

  /**
   * 422 rather than 401 for a wrong current password: the session is still good.
   * On the first sign-in the password being replaced is the temporary one the
   * owner handed out, and the messages call it that.
   */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.usersRepository.findOneByOrFail({ id: userId });
    const temporary = user.mustChangePassword;
    if (!(await bcrypt.compare(dto.currentPassword, user.password))) {
      throw new UnprocessableEntityException({
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        error: 'Unprocessable Entity',
        code: temporary ? 'wrong_temporary_password' : 'wrong_current_password',
        message: temporary
          ? 'A senha provisória não confere'
          : 'A senha atual não confere',
      });
    }
    if (dto.newPassword === dto.currentPassword) {
      throw new UnprocessableEntityException({
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        error: 'Unprocessable Entity',
        code: 'same_password',
        message: temporary
          ? 'A nova senha deve ser diferente da provisória'
          : 'A nova senha deve ser diferente da atual',
      });
    }

    const changes = {
      password: await bcrypt.hash(dto.newPassword, 10),
      passwordChangedAt: new Date(),
      mustChangePassword: false,
    };
    const { affected } = await this.usersRepository.update(
      // Unless the owner handed out another one meanwhile.
      { id: userId, password: user.password },
      changes,
    );
    if (!affected) {
      throw new ConflictException('Sua senha acabou de mudar. Entre de novo.');
    }

    const changed = Object.assign(user, changes);
    return {
      user: withoutPassword(changed),
      access_token: this.generateAccessToken(changed),
    };
  }

  /** A token opened with a previous password is refused. */
  async validateUser(id: string, passwordChangedAt?: number): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Sessão inválida. Entre novamente.');
    }
    if (user.passwordChangedAt?.getTime() !== passwordChangedAt) {
      throw new UnauthorizedException('Sua senha mudou. Entre novamente.');
    }

    return user;
  }

  /** The clinic's zone; São Paulo for someone not yet in a clinic. */
  async timeZoneOf(clinicId: string | null): Promise<string> {
    if (!clinicId) return DEFAULT_TIME_ZONE;
    const clinic = await this.usersRepository.manager.findOne(Clinic, {
      where: { id: clinicId },
      select: { id: true, timeZone: true },
    });
    return clinic?.timeZone ?? DEFAULT_TIME_ZONE;
  }

  /** An "@" means e-mail; anything else is a username. Case never matters. */
  private findByLogin(login: string): Promise<User | null> {
    if (login === '') return Promise.resolve(null);
    if (login.includes('@')) {
      return this.accounts.findByEmail(this.usersRepository.manager, login);
    }
    return this.usersRepository
      .createQueryBuilder('user')
      .where('lower(user.username) = lower(:login)', { login })
      .getOne();
  }

  private generateAccessToken(user: User): string {
    const payload: JwtPayload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      clinicId: user.clinicId,
      ...(user.passwordChangedAt && {
        passwordChangedAt: user.passwordChangedAt.getTime(),
      }),
    };
    return this.jwtService.sign(payload);
  }
}

type PublicUser = Omit<User, 'password' | 'passwordChangedAt'>;

function withoutPassword(user: User): PublicUser {
  const { password: _password, passwordChangedAt: _changed, ...rest } = user;
  return rest;
}
