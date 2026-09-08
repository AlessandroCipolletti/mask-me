import type { RequestHandler } from './$types';
import { submitJob } from '$lib/server/jobs';

export const POST: RequestHandler = (event) => submitJob(event);
