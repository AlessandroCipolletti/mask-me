import { ApiException } from './errors';

interface RateLimiter {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

export async function enforceRateLimit(binding: unknown, key: string): Promise<void> {
	if (!binding || typeof binding !== 'object' || !('limit' in binding)) return;
	const limiter = binding as RateLimiter;
	const result = await limiter.limit({ key });
	if (!result.success) {
		throw new ApiException(429, 'RATE_LIMITED', 'Too many requests. Please try again shortly.');
	}
}
