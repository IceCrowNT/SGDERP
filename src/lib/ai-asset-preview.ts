import { z } from "zod";
const id = z.number().int().positive();
export const changeSchema = z.object({ field: z.string(), before: z.string(), after: z.string() });
export const bulkRowSchema = z.object({
  id,
  name: z.string(),
  version: z.string().datetime(),
  changes: z.array(changeSchema),
});
export const spatialPoint = z.object({
  x: z.number(),
  z: z.number(),
  width: z.number(),
  depth: z.number(),
  angle: z.number(),
});
