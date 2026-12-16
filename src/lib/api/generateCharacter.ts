import type {
	ProcessedCharacterAssets,
	ProcessingProgress,
	ReferencePose
} from '$lib/character-processing/types';
import { OPTIONAL_REFERENCE_POSES } from '$lib/character/constants';
import { processReferencesOffMainThread } from '$lib/character-processing/processInWorker';
import {
	cancelImageJob,
	downloadGeneratedImage,
	submitCanonicalJob,
	submitReferenceJob,
	waitForImageJob,
	type SubmittedImageJob
} from './imageJobClient';

export interface GenerationProgress {
	stage: 'generating' | ProcessingProgress['stage'] | 'ready';
	completed: number;
	total: number;
	message: string;
}

export interface GeneratedCharacter {
	description: string;
	references: ReadonlyMap<ReferencePose, Blob>;
	processed: ProcessedCharacterAssets;
}

const OPTIONAL_POSES = new Set<ReferencePose>(OPTIONAL_REFERENCE_POSES);

const DEPENDENT_POSES: Array<Exclude<ReferencePose, 'front-neutral'>> = [
	'front-open',
	'left-neutral',
	'right-neutral',
	'right-open',
	'left-profile',
	'right-profile',
	'left-deep-profile',
	'right-deep-profile',
	'front-crown',
	'front-wide-open'
];

const TOTAL_REFERENCES = DEPENDENT_POSES.length + 1;

export async function generateCharacter(
	description: string,
	onProgress: (progress: GenerationProgress) => void,
	signal?: AbortSignal,
	turnstileToken = ''
): Promise<GeneratedCharacter> {
	const activeJobs = new Set<SubmittedImageJob>();
	const references = new Map<ReferencePose, Blob>();
	let canonical: SubmittedImageJob | null = null;
	let succeeded = false;

	const submitAndTrack = async (jobPromise: Promise<SubmittedImageJob>) => {
		const job = await jobPromise;
		activeJobs.add(job);
		return job;
	};

	try {
		onProgress({
			stage: 'generating',
			completed: 0,
			total: TOTAL_REFERENCES,
			message: `Generating character — 1/${TOTAL_REFERENCES}`
		});
		canonical = await submitAndTrack(submitCanonicalJob(description, turnstileToken, signal));
		const canonicalResult = await waitForImageJob(canonical, () => undefined, signal);
		activeJobs.delete(canonical);
		references.set('front-neutral', await downloadGeneratedImage(canonicalResult.image, signal));
		onProgress({
			stage: 'generating',
			completed: 1,
			total: TOTAL_REFERENCES,
			message: 'Canonical character ready'
		});

		let nextPose = 0;
		let completed = 1;
		const worker = async () => {
			while (nextPose < DEPENDENT_POSES.length) {
				const pose = DEPENDENT_POSES[nextPose++];
				let lastError: unknown = null;
				for (let attempt = 0; attempt < 2; attempt += 1) {
					try {
						if (!canonical) throw new Error('Canonical generation is unavailable.');
						const job = await submitAndTrack(submitReferenceJob(canonical, pose, '', signal));
						const result = await waitForImageJob(job, () => undefined, signal);
						activeJobs.delete(job);
						references.set(pose, await downloadGeneratedImage(result.image, signal));
						completed += 1;
						onProgress({
							stage: 'generating',
							completed,
							total: TOTAL_REFERENCES,
							message: `Generating references — ${completed}/${TOTAL_REFERENCES}`
						});
						lastError = null;
						break;
					} catch (error) {
						lastError = error;
						if (signal?.aborted) throw error;
					}
				}
				if (lastError) {
					if (OPTIONAL_POSES.has(pose)) {
						console.warn(`Optional reference ${pose} could not be generated:`, lastError);
						continue;
					}
					throw lastError;
				}
			}
		};
		await Promise.all([worker(), worker(), worker()]);

		onProgress({
			stage: 'detecting',
			completed: TOTAL_REFERENCES,
			total: TOTAL_REFERENCES,
			message: 'Building the face mask from the generated images'
		});
		const processed = await processReferencesOffMainThread(references, (progress) => {
			onProgress({ ...progress });
		});
		onProgress({ stage: 'ready', completed: 1, total: 1, message: 'Ready' });
		succeeded = true;
		return { description, references, processed };
	} finally {
		if (!succeeded) {
			await Promise.allSettled([...activeJobs].map((job) => cancelImageJob(job)));
		}
	}
}
