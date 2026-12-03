import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

export function validate<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException({
    message: "Please check the highlighted values.",
    fields: result.error.issues.map(issue => ({ field: issue.path.join("."), message: issue.message })),
  });
  return result.data;
}
export const id = z.string().min(1).max(80);
export const email = z.string().trim().email().max(254).toLowerCase();
export const name = z.string().trim().min(1).max(150);
export const text = z.string().trim().max(20_000);
export const money = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);
export const decimal = z.string().regex(/^\d{1,10}(\.\d{1,4})?$/).refine(value => Number(value) > 0);
export const units = z.number().int().min(1).max(100_000);
export const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100);
export const date = z.string().datetime().transform(value => new Date(value));
export const https = z.string().url().max(2048).refine(value => URL.canParse(value) && new URL(value).protocol === "https:");
export const pagination = z.object({ q: z.string().trim().max(100).optional(), page: z.coerce.number().int().min(1).max(10000).default(1) });

export const address = z.object({
  name, phone: z.string().regex(/^\+?[0-9 -]{10,18}$/), line1: name, line2: z.string().max(150).default(""),
  city: name, state: name, postalCode: z.string().regex(/^[1-9][0-9]{5}$/),
  country: z.literal("IN").default("IN"),
}).strict();
