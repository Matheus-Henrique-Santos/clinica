import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PageQuery } from '../../../shared/pagination/page.query';

/** `?removed=true`; anything other than true or false is refused. */
export const QueryBoolean = () =>
  Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
    const raw = obj[key];
    return raw === 'true' ? true : raw === 'false' ? false : raw;
  });

export class PatientListQuery extends PageQuery {
  /** The removed patients instead of the active ones. */
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  removed?: boolean;
}
