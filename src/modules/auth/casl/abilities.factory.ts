import {
  AbilityBuilder,
  createMongoAbility,
  MongoAbility,
  Subject,
} from '@casl/ability';
import { UserRole } from '../entities/user.entity';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';

/** Subject name (e.g. 'Clinic', 'all') or an object tagged via `subject()`. */
export type AppSubject = Subject;
export type AppAbility = MongoAbility<[string, AppSubject]>;
type AbilityUser = Pick<AuthenticatedUser, 'id' | 'role' | 'clinicId'>;

export class AbilitiesFactory {
  static createForUser(user: AbilityUser) {
    const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);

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
      // No record access yet: a patient portal would need its own audit.
      return build();
    }

    return build();
  }
}
