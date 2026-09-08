import { describe, expect, it } from 'vitest';
import {
	normalizedMouthAperture,
	yawFromMatrix
} from '../../src/lib/character-processing/qualityGates';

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
