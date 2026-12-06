import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { User, UserRole } from '../entities/user.entity';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../shared/testing/mock-repository';

describe('AuthService', () => {
  let users: RepositoryMock<User>;
  let jwt: { sign: jest.Mock };
  let service: AuthService;

  const registration = {
    email: 'ana@example.com',
    password: 'segredo-forte',
    firstName: 'Ana',
    lastName: 'Lima',
  };

  beforeEach(() => {
    users = createRepositoryMock<User>();
    Object.assign(users, {
      manager: {
        findOne: jest.fn().mockResolvedValue({ timeZone: 'America/Manaus' }),
      },
    });
    jwt = { sign: jest.fn().mockReturnValue('signed-token') };
    service = new AuthService(
      asRepository(users),
      jwt as unknown as JwtService,
    );
  });

  describe('register', () => {
    it('stores a bcrypt hash and never returns the password', async () => {
      const result = await service.register(registration);

      const [stored] = users.save.mock.calls[0] as [User];
      expect(stored.password).not.toBe(registration.password);
      expect(await bcrypt.compare(registration.password, stored.password)).toBe(
        true,
      );
      expect(result.user).not.toHaveProperty('password');
      expect(result.access_token).toBe('signed-token');
    });

    it('always creates a patient account, ignoring any role sent by the client', async () => {
      await service.register({
        ...registration,
        role: UserRole.ADMIN,
      } as typeof registration);

      const [stored] = users.save.mock.calls[0] as [User];
      expect(stored.role).toBe(UserRole.PATIENT);
    });

    it('rejects an e-mail that is already registered', async () => {
      users.findOne.mockResolvedValue({ id: 'existing' });

      await expect(service.register(registration)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(users.save).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    const storedUser = async (overrides: Partial<User> = {}) =>
      ({
        id: 'user-1',
        email: registration.email,
        password: await bcrypt.hash(registration.password, 4),
        firstName: 'Ana',
        lastName: 'Lima',
        role: UserRole.CLINIC_OWNER,
        clinicId: 'clinic-1',
        isActive: true,
        ...overrides,
      }) as User;

    it('signs a token carrying the user id, role and clinic', async () => {
      users.findOne.mockResolvedValue(await storedUser());

      const result = await service.login({
        email: registration.email,
        password: registration.password,
      });

      expect(jwt.sign).toHaveBeenCalledWith({
        sub: 'user-1',
        email: registration.email,
        role: UserRole.CLINIC_OWNER,
        clinicId: 'clinic-1',
      });
      expect(result.user).not.toHaveProperty('password');
      expect(result.timeZone).toBe('America/Manaus');
    });

    it.each([
      ['unknown e-mail', null],
      ['wrong password', 'other-password'],
    ])('answers 401 with the same message for %s', async (_case, password) => {
      users.findOne.mockResolvedValue(password ? await storedUser() : null);

      await expect(
        service.login({
          email: registration.email,
          password: password ?? registration.password,
        }),
      ).rejects.toThrow(
        new UnauthorizedException('Usuário/e-mail ou senha inválidos'),
      );
    });

    it('refuses disabled accounts', async () => {
      users.findOne.mockResolvedValue(await storedUser({ isActive: false }));

      await expect(
        service.login({
          email: registration.email,
          password: registration.password,
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(jwt.sign).not.toHaveBeenCalled();
    });
  });
});
