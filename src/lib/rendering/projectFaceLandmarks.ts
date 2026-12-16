import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface FaceProjection {
	cameraDistance: number;
	verticalFovRadians: number;
	viewportWidth: number;
	viewportHeight: number;
	videoWidth: number;
	videoHeight: number;
	scale?: number;
	depthScale?: number;
	offsetX?: number;
	offsetY?: number;
	offsetZ?: number;
	/** Caps how many landmarks are written when the target holds extra vertices. */
	vertexCount?: number;
}

export function projectFaceLandmarks(
	landmarks: readonly NormalizedLandmark[],
	target: Float32Array,
	options: FaceProjection
): void {
	const {
		cameraDistance,
		verticalFovRadians,
		viewportWidth,
		viewportHeight,
		videoWidth,
		videoHeight,
		scale = 1,
		depthScale = 1,
		offsetX = 0,
		offsetY = 0,
		offsetZ = 0,
		vertexCount = Number.POSITIVE_INFINITY
	} = options;

	const height = 2 * Math.tan(verticalFovRadians / 2) * cameraDistance;
	const aspect = viewportWidth / Math.max(1, viewportHeight);
	const width = height * aspect;
	let scaleX = width;
	let scaleY = height;

	if (videoWidth > 0 && videoHeight > 0) {
		const videoAspect = videoWidth / videoHeight;
		if (aspect > videoAspect) scaleY = width / videoAspect;
		else scaleX = height * videoAspect;
	}

	const count = Math.min(landmarks.length, target.length / 3, vertexCount);
	for (let index = 0; index < count; index += 1) {
		const landmark = landmarks[index];
		const z = -landmark.z * scaleX * scale * depthScale + offsetZ;
		const depthRatio = (cameraDistance - z) / cameraDistance;
		const offset = index * 3;

		target[offset] = ((0.5 - landmark.x) * scaleX * scale + offsetX) * depthRatio;
		target[offset + 1] = (-(landmark.y - 0.5) * scaleY * scale + offsetY) * depthRatio;
		target[offset + 2] = z;
	}
}
