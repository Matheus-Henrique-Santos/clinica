import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { IsNull, Repository } from 'typeorm';
import { assertAccountLinkable } from '../../../../shared/tenancy/account-linking';
import { User, UserRole } from '../../../auth/entities/user.entity';
import { CreateReceptionistDto } from '../../dto/create-receptionist.dto';
import {
  NewReceptionistDto,
  ReceptionistDto,
  ReceptionistPasswordDto,
} from '../../dto/receptionist.dto';

/** Reception logins of a clinic: a user with the role, no profile of its own. */
@Injectable()
export class ReceptionistsService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  async list(clinicId: string): Promise<ReceptionistDto[]> {
    const found = await this.users.find({
      where: { clinicId, role: UserRole.RECEPTIONIST },
      order: { firstName: 'ASC', lastName: 'ASC', id: 'ASC' },
    });
    return found.map(toDto);
  }

  async create(
    clinicId: string,
    dto: CreateReceptionistDto,
  ): Promise<NewReceptionistDto> {
    const account = await this.users.findOne({ where: { email: dto.email } });
    if (account) return this.link(clinicId, account);

    const tempPassword = newPassword();
    const created = await this.users.save(
      this.users.create({
        ...dto,
        password: await bcrypt.hash(tempPassword, 10),
        role: UserRole.RECEPTIONIST,
        clinicId,
      }),
    );
    return { ...toDto(created), tempPassword };
  }

  /** There is no "forgot my password": the owner hands out a new one. */
  async resetPassword(
    clinicId: string,
    id: string,
  ): Promise<ReceptionistPasswordDto> {
    const tempPassword = newPassword();
    const { affected } = await this.users.update(
      { id, clinicId, role: UserRole.RECEPTIONIST },
      { password: await bcrypt.hash(tempPassword, 10) },
    );
    if (!affected) throw notFound();
    return { tempPassword };
  }

  /**
   * Takes the login out of the clinic, which cuts the access at once, open
   * sessions included (the guards read role and clinic from the database).
   * The account goes back to the role of who just signed up, so that it can
   * later be hired again, here or elsewhere, in any position.
   */
  async remove(clinicId: string, id: string): Promise<void> {
    const { affected } = await this.users.update(
      { id, clinicId, role: UserRole.RECEPTIONIST },
      { clinicId: null as unknown as string, role: UserRole.PATIENT },
    );
    if (!affected) throw notFound();
  }

  private async link(
    clinicId: string,
    account: User,
  ): Promise<NewReceptionistDto> {
    assertAccountLinkable(account, clinicId);
    // Owner and professionals already reach everything the reception does, and
    // would lose the records with the change of role.
    if (account.clinicId && account.role !== UserRole.PATIENT) {
      throw new ConflictException('Esta pessoa já faz parte da equipe');
    }
    const { affected } = await this.users.update(
      // Still where it was read: another clinic may have linked it meanwhile.
      { id: account.id, clinicId: account.clinicId ?? IsNull() },
      { clinicId, role: UserRole.RECEPTIONIST },
    );
    if (!affected) {
      throw new ConflictException(
        'Este e-mail já pertence a uma conta vinculada a outra clínica',
      );
    }
    return toDto(account);
  }
}

const newPassword = () => randomBytes(6).toString('hex');

const notFound = () => new NotFoundException('Recepcionista não encontrado');

const toDto = ({ id, firstName, lastName, email }: User): ReceptionistDto => ({
  id,
  firstName,
  lastName,
  email,
});
