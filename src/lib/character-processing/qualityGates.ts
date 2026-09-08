import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { ReferencePose } from './types';
import { FACE_INDICES, FACE_VERTEX_COUNT } from '$lib/rendering/faceTopology';

export interface QualityGateResult {
	ok: boolean;
	errors: string[];
	mouthAperture: number;
}

const LEFT_EYE_OUTER = 33;
const RIGHT_EYE_OUTER = 263;
const UPPER_INNER_LIP = 13;
const LOWER_INNER_LIP = 14;

function distance(a: NormalizedLandmark, b: NormalizedLandmark): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

export function normalizedMouthAperture(landmarks: readonly NormalizedLandmark[]): number {
	const eyeDistance = distance(landmarks[LEFT_EYE_OUTER], landmarks[RIGHT_EYE_OUTER]);
	if (eyeDistance <= Number.EPSILON) return 0;
	return distance(landmarks[UPPER_INNER_LIP], landmarks[LOWER_INNER_LIP]) / eyeDistance;
}

export function validateReferenceLandmarks(
	landmarks: readonly NormalizedLandmark[],
	pose: ReferencePose
): QualityGateResult {
	const errors: string[] = [];
	if (landmarks.length < FACE_VERTEX_COUNT) {
		return {
			ok: false,
			errors: [`Expected ${FACE_VERTEX_COUNT} face landmarks.`],
			mouthAperture: 0
		};
	}

	const face = landmarks.slice(0, FACE_VERTEX_COUNT);
	if (face.some((point) => !Number.isFinite(point.x + point.y + point.z))) {
		errors.push('Face landmarks contain invalid coordinates.');
	}

	const outsideCount = face.filter(
		(point) => point.x < -0.05 || point.x > 1.05 || point.y < -0.05 || point.y > 1.05
	).length;
	if (outsideCount > 4) errors.push('Too much of the face is outside the image.');

	let degenerateTriangles = 0;
	for (let offset = 0; offset < FACE_INDICES.length; offset += 3) {
		const a = face[FACE_INDICES[offset]];
		const b = face[FACE_INDICES[offset + 1]];
		const c = face[FACE_INDICES[offset + 2]];
		const twiceArea = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
		if (twiceArea < 1e-7) degenerateTriangles += 1;
	}
	if (degenerateTriangles > 8) errors.push('Too many face triangles are collapsed.');

	const mouthAperture = normalizedMouthAperture(face);
	const expectsOpen = pose === 'front-open' || pose === 'right-open';
	if (expectsOpen && mouthAperture < 0.075) errors.push('The generated mouth is not clearly open.');
	if (!expectsOpen && mouthAperture > 0.11) errors.push('The generated mouth should be closed.');

	const eyeDistance = distance(face[LEFT_EYE_OUTER], face[RIGHT_EYE_OUTER]);
	if (eyeDistance < 0.12) errors.push('The face is too small or too steeply angled.');

	return { ok: errors.length === 0, errors, mouthAperture };
}

export function yawFromMatrix(data: readonly number[] | null): number | null {
	if (!data || data.length < 16) return null;
	return (Math.atan2(data[8], data[0]) * 180) / Math.PI;
}
