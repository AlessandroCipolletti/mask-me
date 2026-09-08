import { json } from '@sveltejs/kit';
import type { ApiErrorCode, ApiFailure } from '$lib/api/contracts';

export class ApiException extends Error {
	constructor(
		readonly status: number,
		readonly code: ApiErrorCode,
		message: string,
		readonly details?: unknown
	) {
		super(message);
		this.name = 'ApiException';
	}
}

export function errorResponse(error: unknown): Response {
	const normalized =
		error instanceof ApiException
			? error
			: new ApiException(500, 'INTERNAL_ERROR', 'An unexpected server error occurred.');

	const body: ApiFailure = {
		ok: false,
		error: {
			code: normalized.code,
			message: normalized.message,
			...(normalized.details === undefined ? {} : { details: normalized.details })
		}
	};

	return json(body, { status: normalized.status });
}

export function upstreamError(error: unknown): ApiException {
	const status =
		typeof error === 'object' &&
		error !== null &&
		'status' in error &&
		typeof error.status === 'number'
			? error.status
			: undefined;

	if (status === 404) return new ApiException(404, 'JOB_NOT_FOUND', 'The image job was not found.');
	if (status === 409)
		return new ApiException(
			409,
			'JOB_NOT_READY',
			'The image job cannot be modified in its current state.'
		);

	return new ApiException(
		502,
		'UPSTREAM_ERROR',
		'The image service could not process the request.'
	);
}
