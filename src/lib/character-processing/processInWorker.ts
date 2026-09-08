import { processCharacterReferences } from './characterProcessor';
import type { ProcessedCharacterAssets, ProcessingProgress, ReferencePose } from './types';

/**
 * Bake generated references on the main thread.
 *
 * MediaPipe's WASM glue never sets `ModuleFactory` inside a Vite module worker, which
 * produced "ModuleFactory not set" after FAL finished generating images. The live
 * webcam landmarker already initializes the same WASM on the main thread.
 */
export async function processReferencesOffMainThread(
	references: ReadonlyMap<ReferencePose, Blob>,
	onProgress?: (progress: ProcessingProgress) => void
): Promise<ProcessedCharacterAssets> {
	return processCharacterReferences(references, onProgress);
}
