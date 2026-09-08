import type { RequestHandler } from './$types';
import { cancelJob, getJob } from '$lib/server/jobs';

function bearerToken(request: Request): string {
	const authorization = request.headers.get('authorization') ?? '';
	return authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
}

export const GET: RequestHandler = (event) =>
	getJob(event, bearerToken(event.request), event.params.requestId);

export const DELETE: RequestHandler = (event) =>
	cancelJob(event, bearerToken(event.request), event.params.requestId);
