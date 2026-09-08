/// <reference lib="webworker" />

import { processCharacterReferences } from './characterProcessor';
import type { ProcessingProgress, ReferencePose } from './types';

type WorkerRequest = {
	id: string;
	references: Array<[ReferencePose, Blob]>;
};

type WorkerResponse =
	| { id: string; type: 'progress'; progress: ProcessingProgress }
	| { id: string; type: 'complete'; result: Awaited<ReturnType<typeof processCharacterReferences>> }
	| { id: string; type: 'error'; message: string };

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
	const { id, references } = event.data;
	try {
		const result = await processCharacterReferences(new Map(references), (progress) => {
			self.postMessage({ id, type: 'progress', progress } satisfies WorkerResponse);
		});
		self.postMessage({ id, type: 'complete', result } satisfies WorkerResponse);
	} catch (error) {
		self.postMessage({
			id,
			type: 'error',
			message: error instanceof Error ? error.message : 'Character processing failed.'
		} satisfies WorkerResponse);
	}
};

export {};
