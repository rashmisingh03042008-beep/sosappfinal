import { z } from 'zod';

const INDIAN_PHONE_REGEX = /^\+91[6-9]\d{9}$/;

/**
 * Normalizes and validates an Indian mobile number into +91XXXXXXXXXX format.
 * Accepts: +919876543210, 919876543210, 09876543210, 9876543210 (with spaces/dashes).
 */
export function normalizeIndianPhone(input: string): string {
  const cleaned = input.replace(/[\s\-().]/g, '');
  let candidate = cleaned;

  if (/^[6-9]\d{9}$/.test(cleaned)) {
    candidate = `+91${cleaned}`;
  } else if (/^0[6-9]\d{9}$/.test(cleaned)) {
    candidate = `+91${cleaned.slice(1)}`;
  } else if (/^91[6-9]\d{9}$/.test(cleaned)) {
    candidate = `+${cleaned}`;
  }

  if (!INDIAN_PHONE_REGEX.test(candidate)) {
    throw new Error('Phone number must be a valid Indian mobile number (+91 followed by 10 digits starting with 6-9)');
  }

  return candidate;
}

export const indianPhoneSchema = z
  .string()
  .trim()
  .min(10, 'Phone number is too short')
  .max(18, 'Phone number is too long')
  .transform((val, ctx) => {
    try {
      return normalizeIndianPhone(val);
    } catch (e) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: e instanceof Error ? e.message : 'Invalid Indian phone number',
      });
      return z.NEVER;
    }
  });

export const coordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100000).optional(),
  batteryPct: z.number().min(0).max(100).optional(),
  charging: z.boolean().optional(),
  source: z.enum(['gps', 'last_known', 'manual']).default('gps'),
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  phone: indianPhoneSchema.optional(),
  email: z.string().trim().email().optional(),
  sosMessageTemplate: z.string().trim().min(10).max(320).optional(),
  disguiseMode: z.enum(['none', 'calculator', 'notes']).optional(),
  disguisePin: z
    .string()
    .regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits')
    .optional(),
  shakeToSos: z.boolean().optional(),
  darkMode: z.boolean().optional(),
  onboardingComplete: z.boolean().optional(),
});

export const contactCreateSchema = z.object({
  name: z.string().trim().min(1, 'Contact name is required').max(60),
  phone: indianPhoneSchema,
  relation: z.string().trim().min(1).max(40).default('Trusted Contact'),
  priority: z.number().int().min(1).max(20).optional(),
});

export const contactUpdateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  phone: indianPhoneSchema.optional(),
  relation: z.string().trim().min(1).max(40).optional(),
  priority: z.number().int().min(1).max(20).optional(),
});

export const contactsReorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1).max(20),
});

export const sosTriggerSchema = z.object({
  clientRequestId: z.string().trim().min(6).max(120),
  location: coordinatesSchema.optional(),
  triggeredVia: z.enum(['button', 'shake', 'shortcut', 'safewalk_auto']).default('button'),
});

export const safeWalkStartSchema = z.object({
  durationMinutes: z.number().min(0.25).max(240), // allows 0.25m (15s) for demo testing up to 4 hours
  destinationNote: z.string().trim().max(160).optional(),
  location: coordinatesSchema.optional(),
});

export const safeWalkExtendSchema = z.object({
  addMinutes: z.number().min(1).max(120),
});

export const locationUpdateSchema = coordinatesSchema.extend({
  timestamp: z.string().datetime().optional(),
});

export const reportCreateSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  category: z.enum(['poor_lighting', 'harassment', 'isolated', 'other']),
  note: z.string().trim().max(240).optional(),
});

export const reportQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(0.5).max(50).default(5),
});

export const nearbyQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  type: z.enum(['all', 'police', 'hospital']).default('all'),
});

export const evidencePresignSchema = z.object({
  chunkIndex: z.number().int().min(0).max(500),
  mimeType: z.enum(['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav']).default('audio/webm'),
  sizeBytes: z.number().int().min(1).max(15 * 1024 * 1024),
});
