import { z } from 'zod';

export const loginSchema = z.object({
  password: z.string({ error: 'password is required' }).min(1, 'password is required').max(1024, 'password is too long'),
});
