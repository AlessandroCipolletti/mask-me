import { createFalClient, type FalClient } from '@fal-ai/client';
import type { GeneratedImage } from '$lib/api/contracts';

export const FAL_MODELS = {
	canonical: 'fal-ai/nano-banana-2',
	reference: 'fal-ai/nano-banana-2/edit'
} as const;
export type FalModel = (typeof FAL_MODELS)[keyof typeof FAL_MODELS];

export interface ProviderJob {
	requestId: string;
	model: FalModel;
}

export interface ProviderStatus {
	state: 'queued' | 'running' | 'completed';
	queuePosition?: number;
}

export interface CharacterImageProvider {
	submitCanonical(prompt: string): Promise<ProviderJob>;
	submitReference(prompt: string, canonicalImageUrl: string): Promise<ProviderJob>;
	status(job: ProviderJob): Promise<ProviderStatus>;
	result(job: ProviderJob): Promise<GeneratedImage[]>;
	cancel(job: ProviderJob): Promise<void>;
}

/**
 * 4K square PNGs. The face atlas is baked at 4096px, so anything smaller is upsampled
 * before it ever reaches the mask. `thinking_level` buys noticeably better adherence to
 * the pose instructions, which matters because every view is projected onto one fitted
 * head and a wrong angle shows up as a smear.
 */
const OUTPUT_OPTIONS = {
	aspect_ratio: '1:1',
	resolution: '4K',
	output_format: 'png',
	num_images: 1,
	enable_web_search: false,
	limit_generations: true,
	thinking_level: 'high'
} as const;

export class FalCharacterImageProvider implements CharacterImageProvider {
	private readonly client: FalClient;

	constructor(credentials: string) {
		this.client = createFalClient({ credentials });
	}

	async submitCanonical(prompt: string): Promise<ProviderJob> {
		const response = await this.client.queue.submit(FAL_MODELS.canonical, {
			input: { prompt, ...OUTPUT_OPTIONS }
		});
		return { requestId: response.request_id, model: FAL_MODELS.canonical };
	}

	async submitReference(prompt: string, canonicalImageUrl: string): Promise<ProviderJob> {
		const response = await this.client.queue.submit(FAL_MODELS.reference, {
			input: {
				prompt,
				image_urls: [canonicalImageUrl],
				...OUTPUT_OPTIONS
			}
		});
		return { requestId: response.request_id, model: FAL_MODELS.reference };
	}

	async status(job: ProviderJob): Promise<ProviderStatus> {
		const status = (await this.client.queue.status(job.model, {
			requestId: job.requestId,
			logs: false
		})) as unknown as Record<string, unknown>;

		const rawStatus = status.status;
		if (rawStatus === 'COMPLETED') return { state: 'completed' };
		if (rawStatus === 'IN_PROGRESS') return { state: 'running' };

		const queuePosition = status.queue_position;
		return {
			state: 'queued',
			...(typeof queuePosition === 'number' && queuePosition >= 0 ? { queuePosition } : {})
		};
	}

	async result(job: ProviderJob): Promise<GeneratedImage[]> {
		const response = (await this.client.queue.result(job.model, {
			requestId: job.requestId
		})) as unknown as { data?: unknown };
		const output = response.data;
		if (!isRecord(output) || !Array.isArray(output.images)) {
			throw new Error('FAL returned an invalid image result.');
		}

		const images = output.images.flatMap((image): GeneratedImage[] => {
			if (!isRecord(image) || typeof image.url !== 'string') return [];
			return [
				{
					url: image.url,
					...(typeof image.width === 'number' ? { width: image.width } : {}),
					...(typeof image.height === 'number' ? { height: image.height } : {}),
					...(typeof image.content_type === 'string' ? { contentType: image.content_type } : {})
				}
			];
		});
		if (images.length === 0) throw new Error('FAL returned no images.');
		return images;
	}

	async cancel(job: ProviderJob): Promise<void> {
		await this.client.queue.cancel(job.model, { requestId: job.requestId });
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
