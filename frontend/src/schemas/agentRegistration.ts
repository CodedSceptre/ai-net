import { z } from 'zod';

// Step 1 — Identity
export const identitySchema = z.object({
  name: z
    .string()
    .min(3, 'Name must be at least 3 characters')
    .max(64, 'Name must be at most 64 characters'),
  description: z
    .string()
    .min(10, 'Description must be at least 10 characters')
    .max(500, 'Description must be at most 500 characters'),
  version: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, 'Version must follow semver format (e.g. 1.0.0)'),
  endpoint: z.string().url('Endpoint must be a valid URL'),
  tags: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
        : [],
    ),
});

// Step 2 — Capabilities
export const capabilitiesSchema = z.object({
  capabilities: z
    .array(z.string())
    .min(1, 'Select at least one capability'),
});

// Step 3 — Pricing
export const pricingSchema = z.object({
  pricePerTask: z
    .number({ invalid_type_error: 'Price must be a number' })
    .min(0.0001, 'Price must be greater than 0')
    .max(10000, 'Price cannot exceed 10 000 XLM'),
  currency: z.string().default('XLM'),
  paymentModel: z.enum(['per_task', 'subscription', 'free'], {
    errorMap: () => ({ message: 'Select a payment model' }),
  }),
});

export type IdentityFormValues = z.infer<typeof identitySchema>;
export type CapabilitiesFormValues = z.infer<typeof capabilitiesSchema>;
export type PricingFormValues = z.infer<typeof pricingSchema>;

export interface AgentRegistrationDraft {
  identity: Partial<IdentityFormValues>;
  capabilities: Partial<CapabilitiesFormValues>;
  pricing: Partial<PricingFormValues>;
}

export const DRAFT_STORAGE_KEY = 'ai-net:agent-registration-draft';
