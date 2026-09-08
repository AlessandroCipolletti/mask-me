import {
	FACE_TOPOLOGY_ID,
	FACE_TOPOLOGY_VERSION,
	FACE_TRIANGLE_COUNT
} from '$lib/rendering/faceTopology';
import { ReferenceImageLandmarker } from './imageLandmarker';
import { canvasToPng, warpViewsToCanonicalAtlas, type WarpView } from './triangleWarp';
import type {
	DetectedReference,
	ProcessedCharacterAssets,
	ProcessingProgress,
	ReferencePose
} from './types';

const MOUTH_LANDMARKS = [
	78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95
] as const;

function smoothstep(edge0: number, edge1: number, value: number): number {
	const amount = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
	return amount * amount * (3 - 2 * amount);
}

function createMouthTexture(
	reference: DetectedReference,
	angledReference: DetectedReference
): OffscreenCanvas | HTMLCanvasElement {
	const canvas =
		typeof OffscreenCanvas !== 'undefined'
			? new OffscreenCanvas(512, 256)
			: Object.assign(document.createElement('canvas'), { width: 512, height: 256 });
	const context = canvas.getContext('2d') as
		| CanvasRenderingContext2D
		| OffscreenCanvasRenderingContext2D
		| null;
	if (!context) throw new Error('Canvas 2D is unavailable.');
	context.clearRect(0, 0, 512, 256);

	const drawReference = (item: DetectedReference, alpha: number, rightHalfOnly = false) => {
		const points = MOUTH_LANDMARKS.map((index) => item.landmarks[index]);
		const minX = Math.min(...points.map((point) => point.x));
		const maxX = Math.max(...points.map((point) => point.x));
		const minY = Math.min(...points.map((point) => point.y));
		const maxY = Math.max(...points.map((point) => point.y));
		const paddingX = (maxX - minX) * 0.18;
		const paddingY = (maxY - minY) * 0.3;
		const sourceX = Math.max(0, (minX - paddingX) * item.image.width);
		const sourceY = Math.max(0, (minY - paddingY) * item.image.height);
		const sourceWidth = Math.min(
			item.image.width - sourceX,
			(maxX - minX + paddingX * 2) * item.image.width
		);
		const sourceHeight = Math.min(
			item.image.height - sourceY,
			(maxY - minY + paddingY * 2) * item.image.height
		);

		context.save();
		context.globalAlpha = alpha;
		if (rightHalfOnly) {
			context.beginPath();
			context.rect(256, 0, 256, 256);
			context.clip();
		}
		context.drawImage(item.image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, 512, 256);
		context.restore();
	};

	drawReference(reference, 1);
	drawReference(angledReference, 0.28, true);
	return canvas;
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
		'right-open'
	];
	const landmarker = new ReferenceImageLandmarker();
	const detected: DetectedReference[] = [];

	try {
		for (let index = 0; index < orderedPoses.length; index += 1) {
			const pose = orderedPoses[index];
			const blob = references.get(pose);
			if (!blob) throw new Error(`Missing required reference: ${pose}.`);
			onProgress?.({
				stage: 'detecting',
				completed: index,
				total: orderedPoses.length,
				message: `Checking ${pose.replaceAll('-', ' ')}`
			});
			detected.push(await landmarker.detect(blob, pose));
		}

		const front = detected.find((item) => item.pose === 'front-neutral');
		const left = detected.find((item) => item.pose === 'left-neutral');
		const right = detected.find((item) => item.pose === 'right-neutral');
		const open = detected.find((item) => item.pose === 'front-open');
		const rightOpen = detected.find((item) => item.pose === 'right-open');
		if (!front || !left || !right || !open || !rightOpen) {
			throw new Error('Reference set is incomplete.');
		}

		onProgress?.({
			stage: 'baking-face',
			completed: 0,
			total: 1,
			message: 'Building face texture'
		});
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
				opacityForTriangle: ([u]) => smoothstep(0.44, 0.12, u) * 0.72
			},
			{
				image: right.image,
				width: right.image.width,
				height: right.image.height,
				landmarks: right.landmarks,
				opacityForTriangle: ([u]) => smoothstep(0.56, 0.88, u) * 0.72
			}
		];
		const faceTexture = await canvasToPng(warpViewsToCanonicalAtlas(views, 2048));

		onProgress?.({ stage: 'baking-mouth', completed: 0, total: 1, message: 'Building mouth' });
		const mouthTexture = await canvasToPng(createMouthTexture(open, rightOpen));

		return {
			faceTexture,
			mouthTexture,
			mapping: {
				topologyId: FACE_TOPOLOGY_ID,
				topologyVersion: FACE_TOPOLOGY_VERSION,
				triangleCount: FACE_TRIANGLE_COUNT,
				textureSize: 2048,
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
