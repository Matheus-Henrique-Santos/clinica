import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TempPasswordDto } from '../../../../shared/tenancy/temp-password.dto';
import { StaffAccounts } from '../../../../shared/tenancy/staff-accounts.service';
import { User, UserRole } from '../../../auth/entities/user.entity';
import { CreateReceptionistDto } from '../../dto/create-receptionist.dto';
import {
  NewReceptionistDto,
  ReceptionistDto,
} from '../../dto/receptionist.dto';

/** Reception logins of a clinic: a user with the role, no profile of its own. */
@Injectable()
export class ReceptionistsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly accounts: StaffAccounts,
  ) {}

  async list(clinicId: string): Promise<ReceptionistDto[]> {
    const found = await this.dataSource.manager.find(User, {
      where: { clinicId, role: UserRole.RECEPTIONIST },
      order: { firstName: 'ASC', lastName: 'ASC', id: 'ASC' },
    });
    return found.map(toDto);
  }

  async create(
    clinicId: string,
    dto: CreateReceptionistDto,
  ): Promise<NewReceptionistDto> {
    return this.dataSource.transaction(async (manager) => {
      const account = await this.accounts.findByEmail(manager, dto.email);
      // Owner and professionals already reach everything the reception does, and
      // would lose the records with the change of role.
      if (account?.clinicId === clinicId && account.role !== UserRole.PATIENT) {
        throw new ConflictException('Esta pessoa já faz parte da equipe');
      }
      const { user, tempPassword } = await this.accounts.join(
        manager,
        clinicId,
        UserRole.RECEPTIONIST,
        dto,
        account,
      );
      return { ...toDto(user), tempPassword };
    });
  }

  async resetPassword(clinicId: string, id: string): Promise<TempPasswordDto> {
    const access = await this.accounts.resetPassword(this.dataSource.manager, {
      id,
      clinicId,
      role: UserRole.RECEPTIONIST,
    });
    if (!access) throw notFound();
    return access;
  }

  async remove(clinicId: string, id: string): Promise<void> {
    const left = await this.accounts.leave(this.dataSource.manager, {
      id,
      clinicId,
      role: UserRole.RECEPTIONIST,
    });
    if (!left) throw notFound();
  }
}

const notFound = () => new NotFoundException('Recepcionista não encontrado');

const toDto = ({ id, firstName, lastName, email }: User): ReceptionistDto => ({
  id,
  firstName,
  lastName,
  email,
});
