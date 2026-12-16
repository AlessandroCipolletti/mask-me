import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
	normalizedMouthAperture,
	validateReferenceLandmarks,
	yawFromMatrix
} from '../../src/lib/character-processing/qualityGates';

/**
 * A plausible frontal face: a filled ellipse of landmarks, which keeps the mesh
 * triangles non-degenerate and the eyes far enough apart.
 */
function spreadFace(horizontalSquash = 1): NormalizedLandmark[] {
	return Array.from({ length: 478 }, (_unused, index) => {
		const angle = index * 2.399;
		const radius = 0.05 + 0.42 * ((index % 37) / 37);
		return {
			x: 0.5 + Math.cos(angle) * radius * 0.6 * horizontalSquash,
			y: 0.5 + Math.sin(angle) * radius,
			z: 0,
			visibility: 1
		};
	});
}

function withEyes(face: NormalizedLandmark[], halfSpan: number): NormalizedLandmark[] {
	face[33] = { x: 0.5 - halfSpan, y: 0.42, z: 0, visibility: 1 };
	face[263] = { x: 0.5 + halfSpan, y: 0.42, z: 0, visibility: 1 };
	face[13] = { x: 0.5, y: 0.6, z: 0, visibility: 1 };
	face[14] = { x: 0.5, y: 0.6, z: 0, visibility: 1 };
	return face;
}

describe('character quality metrics', () => {
	it('normalizes mouth opening by eye distance', () => {
		const points = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
		points[33] = { x: 0.25, y: 0.4, z: 0, visibility: 1 };
		points[263] = { x: 0.75, y: 0.4, z: 0, visibility: 1 };
		points[13] = { x: 0.5, y: 0.6, z: 0, visibility: 1 };
		points[14] = { x: 0.5, y: 0.65, z: 0, visibility: 1 };
		expect(normalizedMouthAperture(points)).toBeCloseTo(0.1);
	});

	it('returns null without a facial matrix', () => {
		expect(yawFromMatrix(null)).toBeNull();
	});
});

describe('the wide gape', () => {
	function withMouth(face: NormalizedLandmark[], gap: number): NormalizedLandmark[] {
		const updated = face.map((point) => ({ ...point }));
		updated[13] = { x: 0.5, y: 0.62 - gap / 2, z: 0, visibility: 1 };
		updated[14] = { x: 0.5, y: 0.62 + gap / 2, z: 0, visibility: 1 };
		return updated;
	}

	const face = withEyes(spreadFace(), 0.16);

	it('rejects a jaw that is merely parted', () => {
		const result = validateReferenceLandmarks(withMouth(face, 0.03), 'front-wide-open');
		expect(result.ok).toBe(false);
		expect(result.errors.join(' ')).toMatch(/not clearly open/i);
	});

	it('accepts that same opening for the ordinary open pose', () => {
		expect(validateReferenceLandmarks(withMouth(face, 0.03), 'front-open').ok).toBe(true);
	});

	it('accepts a real gape', () => {
		expect(validateReferenceLandmarks(withMouth(face, 0.09), 'front-wide-open').ok).toBe(true);
	});
});

describe('steep reference poses', () => {
	it('accepts a foreshortened eye span only for profiles', () => {
		const halfSpan = 0.045;
		expect(validateReferenceLandmarks(withEyes(spreadFace(), halfSpan), 'left-profile').ok).toBe(
			true
		);

		const frontal = validateReferenceLandmarks(withEyes(spreadFace(), halfSpan), 'front-neutral');
		expect(frontal.ok).toBe(false);
		expect(frontal.errors.join(' ')).toMatch(/steeply angled/i);
	});

	it('still rejects a profile whose mesh has collapsed', () => {
		const collapsed = Array.from({ length: 478 }, () => ({
			x: 0.5,
			y: 0.5,
			z: 0,
			visibility: 1
		}));
		const result = validateReferenceLandmarks(withEyes(collapsed, 0.045), 'left-profile');
		expect(result.ok).toBe(false);
		expect(result.errors.join(' ')).toMatch(/collapsed/i);
	});

	it('keeps the strict eye span for the downward crown tilt', () => {
		// Tipping the head forward foreshortens the face vertically, never the eye span.
		expect(validateReferenceLandmarks(withEyes(spreadFace(), 0.045), 'front-crown').ok).toBe(false);
		expect(validateReferenceLandmarks(withEyes(spreadFace(), 0.11), 'front-crown').ok).toBe(true);
	});
});
