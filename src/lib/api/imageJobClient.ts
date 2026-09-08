import { env } from '$env/dynamic/public';
import type { ReferencePose } from '$lib/character-processing/types';

export type ImageJobKind = 'canonical' | 'reference';

export interface SubmittedImageJob {
	requestId: string;
	jobToken: string;
	kind: ImageJobKind;
	pollAfterMs: number;
}

export type ImageJobStatus =
	| { status: 'queued' | 'running'; queuePosition?: number; logs?: string[] }
	| { status: 'complete'; image: { url: string; contentType: string } }
	| { status: 'failed'; error: { code: string; message: string } };

function apiUrl(path: string): string {
	const base = (env.PUBLIC_API_BASE_URL ?? '').replace(/\/$/, '');
	return `${base}${path}`;
}

async function responseJson<T>(response: Response): Promise<T> {
	const body = (await response.json().catch(() => null)) as
		| { ok: true; data: T }
		| { ok: false; error: { message?: string } }
		| null;
	if (!response.ok) {
		const message =
			body && !body.ok && body.error.message
				? body.error.message
				: `Request failed with status ${response.status}.`;
		throw new Error(message);
	}
	if (!body?.ok) throw new Error('The image service returned an invalid response.');
	return body.data;
}

export async function submitCanonicalJob(
	description: string,
	turnstileToken = '',
	signal?: AbortSignal
): Promise<SubmittedImageJob> {
	const response = await fetch(apiUrl('/api/jobs'), {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			type: 'canonical',
			prompt: description,
			...(turnstileToken ? { turnstileToken } : {})
		}),
		signal
	});
	const submitted = await responseJson<Omit<SubmittedImageJob, 'pollAfterMs'>>(response);
	return { ...submitted, pollAfterMs: 2000 };
}

export async function submitReferenceJob(
	canonical: SubmittedImageJob,
	pose: Exclude<ReferencePose, 'front-neutral'>,
	turnstileToken = '',
	signal?: AbortSignal
): Promise<SubmittedImageJob> {
	const response = await fetch(apiUrl('/api/jobs'), {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			type: 'reference',
			canonicalJobToken: canonical.jobToken,
			pose,
			...(turnstileToken ? { turnstileToken } : {})
		}),
		signal
	});
	const submitted = await responseJson<Omit<SubmittedImageJob, 'pollAfterMs'>>(response);
	return { ...submitted, pollAfterMs: 2000 };
}

export async function getImageJob(
	job: SubmittedImageJob,
	signal?: AbortSignal
): Promise<ImageJobStatus> {
	const response = await fetch(apiUrl(`/api/jobs/${encodeURIComponent(job.requestId)}`), {
		headers: { authorization: `Bearer ${job.jobToken}` },
		signal
	});
	const status = await responseJson<{
		status: 'queued' | 'running' | 'completed';
		queuePosition?: number;
		images?: Array<{ url: string; contentType?: string }>;
	}>(response);
	if (status.status === 'completed') {
		const image = status.images?.[0];
		if (!image) throw new Error('The image job completed without an image.');
		return {
			status: 'complete',
			image: { url: image.url, contentType: image.contentType ?? 'image/png' }
		};
	}
	return { status: status.status, queuePosition: status.queuePosition };
}

export async function cancelImageJob(job: SubmittedImageJob): Promise<void> {
	await fetch(apiUrl(`/api/jobs/${encodeURIComponent(job.requestId)}`), {
		method: 'DELETE',
		headers: { authorization: `Bearer ${job.jobToken}` }
	});
}

export async function waitForImageJob(
	job: SubmittedImageJob,
	onStatus: (status: ImageJobStatus) => void,
	signal?: AbortSignal
): Promise<ImageJobStatus & { status: 'complete' }> {
	let delay = Math.max(500, job.pollAfterMs);
	for (;;) {
		if (signal?.aborted) throw new DOMException('Generation cancelled.', 'AbortError');
		const status = await getImageJob(job, signal);
		onStatus(status);
		if (status.status === 'complete') return status;
		if (status.status === 'failed') throw new Error(status.error.message);
		await new Promise<void>((resolve, reject) => {
			const timeout = window.setTimeout(resolve, delay);
			signal?.addEventListener(
				'abort',
				() => {
					window.clearTimeout(timeout);
					reject(new DOMException('Generation cancelled.', 'AbortError'));
				},
				{ once: true }
			);
		});
		delay = Math.min(5000, Math.round(delay * 1.35));
	}
}

export async function downloadGeneratedImage(
	image: { url: string; contentType: string },
	signal?: AbortSignal
): Promise<Blob> {
	const response = await fetch(image.url, { signal });
	if (!response.ok) throw new Error('Generated image could not be downloaded.');
	const blob = await response.blob();
	return blob.type ? blob : new Blob([blob], { type: image.contentType });
}
