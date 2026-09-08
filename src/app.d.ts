// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		interface Platform {
			env: {
				FAL_KEY?: string;
				JOB_TOKEN_SECRET?: string;
				JOB_TOKEN_TTL_SECONDS?: string;
				TURNSTILE_SECRET_KEY?: string;
				TURNSTILE_EXPECTED_HOSTNAME?: string;
				CORS_ORIGIN?: string;
				GENERATION_RATE_LIMITER?: {
					limit(options: { key: string }): Promise<{ success: boolean }>;
				};
				[key: string]: unknown;
			};
			context: {
				waitUntil(promise: Promise<unknown>): void;
				passThroughOnException(): void;
			};
			caches: CacheStorage & { default: Cache };
			cf?: unknown;
		}
	}
}

export {};
