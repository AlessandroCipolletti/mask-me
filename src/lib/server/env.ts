import type { RequestEvent } from '@sveltejs/kit';

export interface ServerEnv {
	FAL_KEY?: string;
	JOB_TOKEN_SECRET?: string;
	JOB_TOKEN_TTL_SECONDS?: string;
	TURNSTILE_SECRET_KEY?: string;
	TURNSTILE_EXPECTED_HOSTNAME?: string;
	CORS_ORIGIN?: string;
}

export function getServerEnv(event: Pick<RequestEvent, 'platform'>): ServerEnv {
	const platformEnv = event.platform?.env as ServerEnv | undefined;
	if (platformEnv) return platformEnv;

	if (typeof process !== 'undefined') {
		return process.env as ServerEnv;
	}

	return {};
}

export function requiredEnv(env: ServerEnv, name: 'FAL_KEY' | 'JOB_TOKEN_SECRET'): string {
	const value = env[name]?.trim();
	if (!value) throw new Error(`Missing required server configuration: ${name}`);
	return value;
}
