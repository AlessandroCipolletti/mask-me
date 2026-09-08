import { processCharacterReferences } from './characterProcessor';
import type { ProcessedCharacterAssets, ProcessingProgress, ReferencePose } from './types';

type WorkerMessage =
	| { id: string; type: 'progress'; progress: ProcessingProgress }
	| { id: string; type: 'complete'; result: ProcessedCharacterAssets }
	| { id: string; type: 'error'; message: string };

export async function processReferencesOffMainThread(
	references: ReadonlyMap<ReferencePose, Blob>,
	onProgress?: (progress: ProcessingProgress) => void
): Promise<ProcessedCharacterAssets> {
	if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
		return processCharacterReferences(references, onProgress);
	}

	const worker = new Worker(new URL('./character-processor.worker.ts', import.meta.url), {
		type: 'module'
	});
	const id = crypto.randomUUID();

	return new Promise<ProcessedCharacterAssets>((resolve, reject) => {
		worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
			if (event.data.id !== id) return;
			if (event.data.type === 'progress') onProgress?.(event.data.progress);
			if (event.data.type === 'complete') {
				worker.terminate();
				resolve(event.data.result);
			}
			if (event.data.type === 'error') {
				worker.terminate();
				reject(new Error(event.data.message));
			}
		};
		worker.onerror = () => {
			worker.terminate();
			void processCharacterReferences(references, onProgress).then(resolve, reject);
		};
		worker.postMessage({ id, references: [...references.entries()] });
	});
}
