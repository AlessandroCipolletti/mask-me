import type { Handle } from '@sveltejs/kit';
import { applyCorsHeaders, corsPreflightResponse } from '$lib/server/cors';

export const handle: Handle = async ({ event, resolve }) => {
	if (!event.url.pathname.startsWith('/api/')) return resolve(event);
	if (event.request.method === 'OPTIONS') return corsPreflightResponse(event);

	const response = await resolve(event);
	return applyCorsHeaders(response, event);
};
