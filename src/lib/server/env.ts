import { env as privateEnv } from '$env/dynamic/private';
import type { RequestEvent } from '@sveltejs/kit';

export interface ServerEnv {
	FAL_KEY?: string;
	JOB_TOKEN_SECRET?: string;
	JOB_TOKEN_TTL_SECONDS?: string;
	TURNSTILE_SECRET_KEY?: string;
	TURNSTILE_EXPECTED_HOSTNAME?: string;
	CORS_ORIGIN?: string;
}

const SERVER_ENV_KEYS = [
	'FAL_KEY',
	'JOB_TOKEN_SECRET',
	'JOB_TOKEN_TTL_SECONDS',
	'TURNSTILE_SECRET_KEY',
	'TURNSTILE_EXPECTED_HOSTNAME',
	'CORS_ORIGIN'
] as const satisfies readonly (keyof ServerEnv)[];

function firstValue(...values: Array<string | undefined>): string | undefined {
	for (const value of values) {
		const trimmed = value?.trim();
		if (trimmed) return trimmed;
	}
	return undefined;
}

export function getServerEnv(event: Pick<RequestEvent, 'platform'>): ServerEnv {
	const platformEnv = event.platform?.env as ServerEnv | undefined;
	const env: ServerEnv = {};

	for (const key of SERVER_ENV_KEYS) {
		env[key] = firstValue(platformEnv?.[key], privateEnv[key], process.env[key]);
	}

	return env;
}

export function requiredEnv(env: ServerEnv, name: 'FAL_KEY' | 'JOB_TOKEN_SECRET'): string {
	const value = env[name]?.trim();
	if (!value) throw new Error(`Missing required server configuration: ${name}`);
	return value;
}
