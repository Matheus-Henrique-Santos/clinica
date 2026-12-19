import type { Type } from '@nestjs/common';
import { PartialType } from '@nestjs/swagger';
import { ValidateIf } from 'class-validator';

/**
 * May be left out, never null: for what the database always needs. (On
 * `@IsOptional()` a null skips every check and reaches the column.)
 */
export const MayBeOmitted = () =>
  ValidateIf((_, value: unknown) => value !== undefined);

/**
 * The fields of a creation, none of them required. Null clears only what the
 * creation itself declares with `@IsOptional()`. From `@nestjs/swagger`, so
 * that the document lists the fields too.
 */
export const Changes = <T>(dto: Type<T>) =>
  PartialType(dto, { skipNullProperties: false });
