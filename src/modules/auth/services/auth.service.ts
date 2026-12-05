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
    const user = await this.usersRepository.findOne({
      where: { email: dto.email },
    });

    if (!user) {
      throw new UnauthorizedException('Email ou senha inválidos');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Email ou senha inválidos');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('User account is disabled');
    }

    const result = withoutPassword(user);
    return {
      user: result,
      access_token: this.generateAccessToken(result),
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
