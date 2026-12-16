import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { ReferencePose } from '$lib/character/constants';

export type { ReferencePose };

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
	headTexture: Blob | null;
	mapping: {
		topologyId: string;
		topologyVersion: number;
		triangleCount: number;
		textureSize: number;
		headAtlasSize?: number;
		headBand?: {
			ringCount: number;
			segmentsPerEdge: number;
			atlasWidth: number;
			atlasHeight: number;
		};
		views: Array<{
			pose: ReferencePose;
			landmarks: Array<[number, number, number]>;
			matrix: number[] | null;
			yawDegrees: number | null;
			mouthAperture: number;
		}>;
	};
}
