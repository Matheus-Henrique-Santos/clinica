/** A reception login, without anything a clinic does not need to see. */
export class ReceptionistDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export class NewReceptionistDto extends ReceptionistDto {
  /** Shown only in this answer; also new for an account that already existed. */
  tempPassword?: string;
}
