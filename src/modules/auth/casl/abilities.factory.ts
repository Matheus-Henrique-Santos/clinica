import { Ability, AbilityBuilder, AbilityClass } from '@casl/ability';
import { User, UserRole } from '../entities/user.entity';

type Subject = string | 'all';
export type AppAbility = Ability<[string, Subject]>;

export class AbilitiesFactory {
  static createForUser(user: User) {
    const { can, build } = new AbilityBuilder<AppAbility>(
      Ability as AbilityClass<AppAbility>,
    );

    if (user.role === UserRole.ADMIN) {
      can('manage', 'all');
      return build();
    }

    if (user.role === UserRole.CLINIC_OWNER) {
      can('create', 'Clinic');
      can(['read', 'update', 'delete'], 'Clinic', { ownerUserId: user.id });
      can('manage', 'Professional', { clinicId: user.clinicId });
      can('manage', 'Patient', { clinicId: user.clinicId });
      can('manage', 'Appointment', { clinicId: user.clinicId });
      can('read', 'User');
      return build();
    }

    if (user.role === UserRole.PROFESSIONAL) {
      can('read', 'Clinic', { id: user.clinicId });
      can('read', 'Professional', { userId: user.id });
      can(['read', 'update'], 'Professional', { userId: user.id });
      can('read', 'Patient', { clinicId: user.clinicId });
      can('read', 'Appointment', { clinicId: user.clinicId });
      can('read', 'Appointment', { professionalId: user.id });
      can('update', 'Appointment', { professionalId: user.id });
      can('read', 'User');
      can('read', 'Evolution', { clinicId: user.clinicId });
      return build();
    }

    if (user.role === UserRole.RECEPTIONIST) {
      can('read', 'Clinic', { id: user.clinicId });
      can('manage', 'Patient', { clinicId: user.clinicId });
      can('manage', 'Appointment', { clinicId: user.clinicId });
      can('read', 'Professional', { clinicId: user.clinicId });
      can('read', 'User');
      return build();
    }

    if (user.role === UserRole.PATIENT) {
      can('read', 'User', { id: user.id });
      can('read', 'Patient', { userId: user.id });
      can('update', 'Patient', { userId: user.id });
      can('read', 'Appointment', { patientId: user.id });
      can('read', 'Clinic', { id: user.clinicId });
      can('read', 'Evolution', { patientId: user.id });
      return build();
    }

    return build();
  }
}
