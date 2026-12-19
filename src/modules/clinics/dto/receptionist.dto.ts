/** A reception login, without anything a clinic does not need to see. */
export class ReceptionistDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export class NewReceptionistDto extends ReceptionistDto {
  /** Shown only in this answer; absent when an existing account was linked. */
  tempPassword?: string;
}

export class ReceptionistPasswordDto {
  /** Shown only in this answer. The previous password stops working. */
  tempPassword: string;
}
