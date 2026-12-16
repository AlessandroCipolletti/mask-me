import {
	FACE_TOPOLOGY_ID,
	FACE_TOPOLOGY_VERSION,
	FACE_TRIANGLE_COUNT
} from '$lib/rendering/faceTopology';
import { SKULL_RING_COUNT, SKULL_SEGMENTS_PER_EDGE } from '$lib/rendering/headTopology';
import { OPTIONAL_REFERENCE_POSES, type ReferencePose } from '$lib/character/constants';
import { bakeHeadAtlas, HEAD_ATLAS_HEIGHT, HEAD_ATLAS_SIZE, HEAD_ATLAS_WIDTH } from './headAtlas';
import { ReferenceImageLandmarker } from './imageLandmarker';
import { bakeMouthAtlas } from './mouthAtlas';
import { canvasToPng, warpViewsToCanonicalAtlas, type WarpView } from './triangleWarp';
import type { DetectedReference, ProcessedCharacterAssets, ProcessingProgress } from './types';

const FACE_ATLAS_SIZE = 4096;
const OPTIONAL_POSES = new Set<ReferencePose>(OPTIONAL_REFERENCE_POSES);

/**
 * Where a turned view is allowed to take over the face atlas, in atlas u.
 *
 * The outer eye corner sits at u = 0.28 and the temple runs from 0.105 out to the edge, so
 * the ramp has to be spent before it reaches the eye. The frontal photo sees the eyes dead
 * on and a turned view cannot improve on that; letting one bleed that far in only doubles
 * every eyelash a fraction of a pixel out of register.
 */
const EYE_EDGE = 0.3;
const TEMPLE = 0.06;
const SIDE_VIEW_SHARE = 0.72;

/** How much of the atlas a turned view claims at `u`, mirrored for the right-hand view. */
export function sideViewShare(u: number, mirrored: boolean): number {
	const position = mirrored ? 1 - u : u;
	return smoothstep(EYE_EDGE, TEMPLE, position) * SIDE_VIEW_SHARE;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
	const amount = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
	return amount * amount * (3 - 2 * amount);
}

export async function processCharacterReferences(
	references: ReadonlyMap<ReferencePose, Blob>,
	onProgress?: (progress: ProcessingProgress) => void
): Promise<ProcessedCharacterAssets> {
	const orderedPoses: ReferencePose[] = [
		'front-neutral',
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
	const landmarker = new ReferenceImageLandmarker();
	const detected: DetectedReference[] = [];

	try {
		for (let index = 0; index < orderedPoses.length; index += 1) {
			const pose = orderedPoses[index];
			const blob = references.get(pose);
			if (!blob) {
				if (OPTIONAL_POSES.has(pose)) continue;
				throw new Error(`Missing required reference: ${pose}.`);
			}
			onProgress?.({
				stage: 'detecting',
				completed: index,
				total: orderedPoses.length,
				message: `Checking ${pose.replaceAll('-', ' ')}`
			});
			try {
				detected.push(await landmarker.detect(blob, pose));
			} catch (error) {
				if (!OPTIONAL_POSES.has(pose)) throw error;
				console.warn(`Skipping optional reference ${pose}:`, error);
			}
		}

		const front = detected.find((item) => item.pose === 'front-neutral');
		const left = detected.find((item) => item.pose === 'left-neutral');
		const right = detected.find((item) => item.pose === 'right-neutral');
		const leftProfile = detected.find((item) => item.pose === 'left-profile');
		const rightProfile = detected.find((item) => item.pose === 'right-profile');
		const wideOpen = detected.find((item) => item.pose === 'front-wide-open');
		if (!front || !left || !right || !leftProfile || !rightProfile || !wideOpen) {
			throw new Error('Reference set is incomplete.');
		}

		onProgress?.({
			stage: 'baking-face',
			completed: 0,
			total: 1,
			message: 'Building face texture'
		});
		// Only the frontal photo and the two shallow turns touch the face atlas. The atlas
		// covers the face oval and nothing else, and a thirty degree turn already shows all
		// of it, so a steeper view can add no detail — it can only misregister. That matters
		// most at the temples, which sit at the very edge of the atlas: there the face is so
		// foreshortened that the eye is a few percent of the image away from the temple, and
		// a small landmark error is enough to warp the eye onto the temple triangles.
		const views: WarpView[] = [
			{
				image: front.image,
				width: front.image.width,
				height: front.image.height,
				landmarks: front.landmarks
			},
			{
				image: left.image,
				width: left.image.width,
				height: left.image.height,
				landmarks: left.landmarks,
				opacityForTriangle: ([u]) => sideViewShare(u, false)
			},
			{
				image: right.image,
				width: right.image.width,
				height: right.image.height,
				landmarks: right.landmarks,
				opacityForTriangle: ([u]) => sideViewShare(u, true)
			}
		];
		const faceTexture = await canvasToPng(warpViewsToCanonicalAtlas(views, FACE_ATLAS_SIZE));

		onProgress?.({ stage: 'baking-mouth', completed: 0, total: 1, message: 'Building mouth' });
		const mouthTexture = await canvasToPng(bakeMouthAtlas(wideOpen));

		const headTexture = await bakeHeadAtlas(detected, (completed, total) => {
			onProgress?.({
				stage: 'baking-face',
				completed,
				total,
				message: `Wrapping the head — view ${completed}/${total}`
			});
		});

		return {
			faceTexture,
			mouthTexture,
			headTexture,
			mapping: {
				topologyId: FACE_TOPOLOGY_ID,
				topologyVersion: FACE_TOPOLOGY_VERSION,
				triangleCount: FACE_TRIANGLE_COUNT,
				textureSize: FACE_ATLAS_SIZE,
				headAtlasSize: HEAD_ATLAS_SIZE,
				headBand: {
					ringCount: SKULL_RING_COUNT,
					segmentsPerEdge: SKULL_SEGMENTS_PER_EDGE,
					atlasWidth: HEAD_ATLAS_WIDTH,
					atlasHeight: HEAD_ATLAS_HEIGHT
				},
				views: detected.map((item) => ({
					pose: item.pose,
					landmarks: item.landmarks.map((point) => [point.x, point.y, point.z]),
					matrix: item.matrix,
					yawDegrees: item.yawDegrees,
					mouthAperture: item.mouthAperture
				}))
			}
		};
	} finally {
		landmarker.close();
		for (const item of detected) item.image.close();
	}
}
