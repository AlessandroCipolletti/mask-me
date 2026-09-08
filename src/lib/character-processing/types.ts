import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export const REFERENCE_POSES = [
	'front-neutral',
	'front-open',
	'left-neutral',
	'right-neutral',
	'right-open'
] as const;

export type ReferencePose = (typeof REFERENCE_POSES)[number];

export interface DetectedReference {
	pose: ReferencePose;
	image: ImageBitmap;
	landmarks: NormalizedLandmark[];
	matrix: number[] | null;
	yawDegrees: number | null;
	mouthAperture: number;
}

export interface ProcessingProgress {
	stage: 'detecting' | 'baking-face' | 'baking-mouth' | 'packaging';
	completed: number;
	total: number;
	message: string;
}

export interface ProcessedCharacterAssets {
	faceTexture: Blob;
	mouthTexture: Blob | null;
	mapping: {
		topologyId: string;
		topologyVersion: number;
		triangleCount: number;
		textureSize: number;
		views: Array<{
			pose: ReferencePose;
			landmarks: Array<[number, number, number]>;
			matrix: number[] | null;
			yawDegrees: number | null;
			mouthAperture: number;
		}>;
	};
}
