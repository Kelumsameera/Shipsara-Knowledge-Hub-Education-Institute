import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { studentRegistrationSchema } from '@skh/validation';
import { patchOf } from '../src/common/core';

describe('patchOf', () => {
  const schema = z.object({ name: z.string().min(2), mode: z.enum(['PHYSICAL', 'ONLINE']).default('PHYSICAL'), tags: z.array(z.string()).max(2).default([]) });
  it('changes only the fields that were sent', () => { expect(patchOf(schema).parse({ name: 'Maths' })).toEqual({ name: 'Maths' }); });
  it('still validates the fields that were sent', () => {
    expect(patchOf(schema).safeParse({ mode: 'X' }).success).toBe(false);
    expect(patchOf(schema).safeParse({ tags: ['a', 'b', 'c'] }).success).toBe(false);
    expect(patchOf(schema).parse({ mode: 'ONLINE' })).toEqual({ mode: 'ONLINE' });
  });
  it('leaves the create schema and its defaults alone', () => { expect(schema.parse({ name: 'Maths' })).toEqual({ name: 'Maths', mode: 'PHYSICAL', tags: [] }); });
  it('does not reset a student\'s medium when another field is edited', () => { expect(patchOf(studentRegistrationSchema).parse({ school: 'A School' })).toEqual({ school: 'A School' }); });
});
