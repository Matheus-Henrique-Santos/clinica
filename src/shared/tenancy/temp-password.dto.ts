export class TempPasswordDto {
  /** What the person signs in with, which the contact e-mail may differ from. */
  email: string;
  /** Shown only in this answer. The previous password stops working. */
  tempPassword: string;
}
