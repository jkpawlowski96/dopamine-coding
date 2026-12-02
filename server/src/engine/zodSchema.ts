import type { z } from 'zod';
import { zodToJsonSchema as convert } from 'zod-to-json-schema';

export function zodToJsonSchema(schema: z.ZodTypeAny): object {
  const { $schema: _drop, ...rest } = convert(schema, { $refStrategy: 'none', target: 'jsonSchema7' }) as Record<string, unknown>;
  return rest;
}
