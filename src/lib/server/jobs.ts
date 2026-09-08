import { json, type RequestEvent } from '@sveltejs/kit';
import {
	submitJobSchema,
	type ApiSuccess,
	type CancelledJob,
	type JobStatus,
	type SubmittedJob,
	type SubmitJobRequest
} from '$lib/api/contracts';
import { canonicalPrompt, referencePosePrompt } from '$lib/api/prompts';
import {
	FAL_MODELS,
	FalCharacterImageProvider,
	type CharacterImageProvider,
	type FalModel,
	type ProviderJob
} from './character-image-provider';
import { getServerEnv, requiredEnv } from './env';
import { ApiException, errorResponse, upstreamError } from './errors';
import { signJobToken, verifyJobToken, type JobTokenPayload } from './job-token';
import { enforceRateLimit } from './rate-limit';
import { enforceTurnstile } from './turnstile';

type JobEvent = Pick<RequestEvent, 'request' | 'platform' | 'getClientAddress'>;

export async function submitJob(
	event: JobEvent,
	providerFactory: (credentials: string) => CharacterImageProvider = (credentials) =>
		new FalCharacterImageProvider(credentials)
): Promise<Response> {
	try {
		const request = await parseSubmitRequest(event.request);
		const env = getServerEnv(event as RequestEvent);
		await enforceRateLimit(
			event.platform?.env.GENERATION_RATE_LIMITER,
			clientAddress(event) ?? 'unknown'
		);
		if (request.type === 'canonical') {
			await enforceTurnstile({
				secret: env.TURNSTILE_SECRET_KEY,
				token: request.turnstileToken,
				remoteIp: clientAddress(event),
				expectedHostname: env.TURNSTILE_EXPECTED_HOSTNAME
			});
		}

		const secret = getRequired(env, 'JOB_TOKEN_SECRET');
		const provider = providerFactory(getRequired(env, 'FAL_KEY'));
		const job =
			request.type === 'canonical'
				? await provider.submitCanonical(canonicalPrompt(request.prompt))
				: await submitReference(request, provider, secret);

		const token = await signJobToken(
			{
				requestId: job.requestId,
				model: job.model,
				kind: request.type,
				...(request.type === 'reference' ? { pose: request.pose } : {})
			},
			secret,
			tokenTtl(env.JOB_TOKEN_TTL_SECONDS)
		);
		const data: SubmittedJob = {
			requestId: job.requestId,
			jobToken: token,
			kind: request.type,
			...(request.type === 'reference' ? { pose: request.pose } : {}),
			status: 'queued'
		};
		return json({ ok: true, data } satisfies ApiSuccess<SubmittedJob>, { status: 202 });
	} catch (error) {
		return errorResponse(normalizeError(error));
	}
}

export async function getJob(
	event: Pick<RequestEvent, 'platform'>,
	token: string,
	requestId: string,
	providerFactory: (credentials: string) => CharacterImageProvider = (credentials) =>
		new FalCharacterImageProvider(credentials)
): Promise<Response> {
	try {
		const { payload, provider } = await resolveJob(event, token, providerFactory);
		if (payload.requestId !== requestId) {
			throw new ApiException(401, 'UNAUTHORIZED', 'The job token does not match this request.');
		}
		const status = await provider.status(toProviderJob(payload));
		const images =
			status.state === 'completed' ? await provider.result(toProviderJob(payload)) : undefined;
		const data: JobStatus = {
			requestId,
			kind: payload.kind,
			...(payload.pose ? { pose: payload.pose } : {}),
			status: status.state,
			...(status.queuePosition === undefined ? {} : { queuePosition: status.queuePosition }),
			...(images ? { images } : {})
		};
		return json({ ok: true, data } satisfies ApiSuccess<JobStatus>);
	} catch (error) {
		return errorResponse(normalizeError(error));
	}
}

export async function cancelJob(
	event: Pick<RequestEvent, 'platform'>,
	token: string,
	requestId: string,
	providerFactory: (credentials: string) => CharacterImageProvider = (credentials) =>
		new FalCharacterImageProvider(credentials)
): Promise<Response> {
	try {
		const { payload, provider } = await resolveJob(event, token, providerFactory);
		if (payload.requestId !== requestId) {
			throw new ApiException(401, 'UNAUTHORIZED', 'The job token does not match this request.');
		}
		await provider.cancel(toProviderJob(payload));
		return json({ ok: true, data: { cancelled: true } } satisfies ApiSuccess<CancelledJob>);
	} catch (error) {
		return errorResponse(normalizeError(error));
	}
}

async function submitReference(
	request: Extract<SubmitJobRequest, { type: 'reference' }>,
	provider: CharacterImageProvider,
	secret: string
): Promise<ProviderJob> {
	const canonical = await verifyJobToken(request.canonicalJobToken, secret);
	if (canonical.kind !== 'canonical' || canonical.model !== FAL_MODELS.canonical) {
		throw new ApiException(401, 'UNAUTHORIZED', 'A valid canonical job token is required.');
	}

	const canonicalJob = toProviderJob(canonical);
	const status = await provider.status(canonicalJob);
	if (status.state !== 'completed') {
		throw new ApiException(409, 'JOB_NOT_READY', 'The canonical image is not ready.');
	}
	const [image] = await provider.result(canonicalJob);
	if (!image) throw new ApiException(502, 'UPSTREAM_ERROR', 'The canonical image is unavailable.');
	return provider.submitReference(referencePosePrompt(request.pose), image.url);
}

async function resolveJob(
	event: Pick<RequestEvent, 'platform'>,
	token: string,
	providerFactory: (credentials: string) => CharacterImageProvider
): Promise<{ payload: JobTokenPayload; provider: CharacterImageProvider }> {
	const env = getServerEnv(event as RequestEvent);
	const payload = await verifyJobToken(token, getRequired(env, 'JOB_TOKEN_SECRET'));
	if (payload.model !== FAL_MODELS.canonical && payload.model !== FAL_MODELS.reference) {
		throw new ApiException(401, 'UNAUTHORIZED', 'The job token is invalid or expired.');
	}
	return {
		payload,
		provider: providerFactory(getRequired(env, 'FAL_KEY'))
	};
}

async function parseSubmitRequest(request: Request): Promise<SubmitJobRequest> {
	const contentLength = Number.parseInt(request.headers.get('content-length') ?? '0', 10);
	if (Number.isFinite(contentLength) && contentLength > 16 * 1024) {
		throw new ApiException(413, 'VALIDATION_ERROR', 'The request body is too large.');
	}
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		throw new ApiException(400, 'VALIDATION_ERROR', 'The request body must be valid JSON.');
	}
	const parsed = submitJobSchema.safeParse(body);
	if (!parsed.success) {
		throw new ApiException(
			400,
			'VALIDATION_ERROR',
			'The request body is invalid.',
			parsed.error.flatten()
		);
	}
	return parsed.data;
}

function toProviderJob(payload: JobTokenPayload): ProviderJob {
	return { requestId: payload.requestId, model: payload.model as FalModel };
}

function tokenTtl(value: string | undefined): number {
	if (!value) return 86_400;
	const parsed = Number.parseInt(value, 10);
	return Number.isFinite(parsed) && parsed >= 300 && parsed <= 604_800 ? parsed : 86_400;
}

function clientAddress(event: JobEvent): string | undefined {
	try {
		return event.getClientAddress();
	} catch {
		return event.request.headers.get('CF-Connecting-IP') ?? undefined;
	}
}

function getRequired(
	env: ReturnType<typeof getServerEnv>,
	name: 'FAL_KEY' | 'JOB_TOKEN_SECRET'
): string {
	try {
		return requiredEnv(env, name);
	} catch {
		throw new ApiException(503, 'CONFIGURATION_ERROR', 'The image service is not configured.');
	}
}

function normalizeError(error: unknown): unknown {
	if (error instanceof ApiException) return error;
	return upstreamError(error);
}
