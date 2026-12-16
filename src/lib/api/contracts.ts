import { z } from 'zod';

export const REFERENCE_POSES = [
	'front-open',
	'left-neutral',
	'right-neutral',
	'right-open',
	'left-profile',
	'right-profile',
	'front-crown',
	'front-wide-open',
	'left-deep-profile',
	'right-deep-profile'
] as const;
export const referencePoseSchema = z.enum(REFERENCE_POSES);
export type ReferencePose = z.infer<typeof referencePoseSchema>;

const turnstileTokenSchema = z.string().trim().min(1).max(2048).optional();

export const canonicalSubmitSchema = z.object({
	type: z.literal('canonical'),
	prompt: z.string().trim().min(3).max(2000),
	turnstileToken: turnstileTokenSchema
});

export const referenceSubmitSchema = z.object({
	type: z.literal('reference'),
	pose: referencePoseSchema,
	canonicalJobToken: z.string().trim().min(20).max(4096),
	turnstileToken: turnstileTokenSchema
});

export const submitJobSchema = z.discriminatedUnion('type', [
	canonicalSubmitSchema,
	referenceSubmitSchema
]);

export type CanonicalSubmitRequest = z.infer<typeof canonicalSubmitSchema>;
export type ReferenceSubmitRequest = z.infer<typeof referenceSubmitSchema>;
export type SubmitJobRequest = z.infer<typeof submitJobSchema>;

export const jobStateSchema = z.enum(['queued', 'running', 'completed']);
export type JobState = z.infer<typeof jobStateSchema>;

export const generatedImageSchema = z.object({
	url: z.string().url(),
	width: z.number().int().positive().optional(),
	height: z.number().int().positive().optional(),
	contentType: z.string().optional()
});
export type GeneratedImage = z.infer<typeof generatedImageSchema>;

export const jobKindSchema = z.enum(['canonical', 'reference']);
export type JobKind = z.infer<typeof jobKindSchema>;

export const submittedJobSchema = z.object({
	requestId: z.string(),
	jobToken: z.string(),
	kind: jobKindSchema,
	pose: referencePoseSchema.optional(),
	status: z.literal('queued')
});
export type SubmittedJob = z.infer<typeof submittedJobSchema>;

export const jobStatusSchema = z.object({
	requestId: z.string(),
	kind: jobKindSchema,
	pose: referencePoseSchema.optional(),
	status: jobStateSchema,
	queuePosition: z.number().int().nonnegative().optional(),
	images: z.array(generatedImageSchema).optional()
});
export type JobStatus = z.infer<typeof jobStatusSchema>;

export const cancelledJobSchema = z.object({ cancelled: z.literal(true) });
export type CancelledJob = z.infer<typeof cancelledJobSchema>;

export const healthSchema = z.object({ status: z.literal('ok') });
export type Health = z.infer<typeof healthSchema>;

export const API_ERROR_CODES = [
	'VALIDATION_ERROR',
	'CONFIGURATION_ERROR',
	'UNAUTHORIZED',
	'JOB_NOT_FOUND',
	'JOB_NOT_READY',
	'TURNSTILE_REQUIRED',
	'TURNSTILE_FAILED',
	'RATE_LIMITED',
	'UPSTREAM_ERROR',
	'INTERNAL_ERROR'
] as const;

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
	code: apiErrorCodeSchema,
	message: z.string(),
	details: z.unknown().optional()
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export type ApiSuccess<T> = { ok: true; data: T };
export type ApiFailure = { ok: false; error: ApiError };
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export const API_ROUTES = {
	health: '/api/health',
	jobs: '/api/jobs',
	job(requestId: string): string {
		return `/api/jobs/${encodeURIComponent(requestId)}`;
	}
} as const;
