import type { Prisma, User } from '@prisma/client';
import { AppError } from './errors.js';
export type Viewer = Pick<User, 'id' | 'role' | 'dateOfBirth'>;
// UTC calendar age. February 29 birthdays advance on March 1 in non-leap years.
export function ageOn(dob: Date, now = new Date()) {
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  if (
    now.getUTCMonth() < dob.getUTCMonth() ||
    (now.getUTCMonth() === dob.getUTCMonth() &&
      now.getUTCDate() < dob.getUTCDate())
  )
    age--;
  return age;
}
export function validateBirthDate(date: string, now = new Date()) {
  const dob = new Date(date + 'T00:00:00Z');
  if (dob > now || ageOn(dob, now) > 120)
    throw new AppError(
      400,
      'INVALID_BIRTH_DATE',
      'Date of birth must be in the past and within 120 years',
    );
  return dob;
}
export function visibility(
  viewer?: Viewer,
  now = new Date(),
): Prisma.MovieWhereInput {
  return viewer?.role === 'ADMIN'
    ? {}
    : {
        minimumAge: {
          not: null,
          lte: viewer ? ageOn(viewer.dateOfBirth, now) : 0,
        },
      };
}
