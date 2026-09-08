import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { ApiSuccess, Health } from '$lib/api/contracts';

export const GET: RequestHandler = () =>
	json({ ok: true, data: { status: 'ok' } } satisfies ApiSuccess<Health>);
