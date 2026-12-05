import { z } from 'zod';

const USERNAME_MESSAGE = 'Enter your username.';
const PASSWORD_MESSAGE = 'Enter your password.';

export const loginSchema = z
  .object({
    username: z
      .string({ required_error: USERNAME_MESSAGE, invalid_type_error: USERNAME_MESSAGE })
      .trim()
      .min(1, USERNAME_MESSAGE)
      .max(64, 'Username must be at most 64 characters.')
      // PostgreSQL text cannot hold NUL; refusing it here keeps the user lookup from failing.
      .refine((val) => !val.includes('\u0000'), 'Username cannot contain a null character.'),
    password: z
      .string({ required_error: PASSWORD_MESSAGE, invalid_type_error: PASSWORD_MESSAGE })
      .min(1, PASSWORD_MESSAGE)
      .max(256, 'Password must be at most 256 characters.'),
  })
  .strict();
