import type { RequestEvent } from '@sveltejs/kit';
import { getServerEnv } from './env';

const METHODS = 'GET, POST, DELETE, OPTIONS';
const HEADERS = 'Content-Type, Authorization';

export function allowedCorsOrigin(
	event: Pick<RequestEvent, 'request' | 'url' | 'platform'>
): string | null {
	const origin = event.request.headers.get('origin');
	if (!origin || origin === event.url.origin) return null;

	const configured = getServerEnv(event).CORS_ORIGIN;
	if (!configured) return null;
	const allowed = configured
		.split(',')
		.map((value) => value.trim())
		.filter(Boolean);

	if (allowed.includes('*')) return '*';
	return allowed.includes(origin) ? origin : null;
}

export function applyCorsHeaders(
	response: Response,
	event: Pick<RequestEvent, 'request' | 'url' | 'platform'>
): Response {
	const origin = allowedCorsOrigin(event);
	if (!origin) return response;

	response.headers.set('Access-Control-Allow-Origin', origin);
	response.headers.set('Access-Control-Allow-Methods', METHODS);
	response.headers.set('Access-Control-Allow-Headers', HEADERS);
	response.headers.set('Access-Control-Max-Age', '86400');
	if (origin !== '*') {
		const vary = response.headers.get('Vary');
		response.headers.set('Vary', vary ? `${vary}, Origin` : 'Origin');
	}
	return response;
}

export function corsPreflightResponse(
	event: Pick<RequestEvent, 'request' | 'url' | 'platform'>
): Response {
	const origin = event.request.headers.get('origin');
	if (origin && origin !== event.url.origin && !allowedCorsOrigin(event)) {
		return new Response(null, { status: 403 });
	}
	return applyCorsHeaders(new Response(null, { status: 204 }), event);
}
