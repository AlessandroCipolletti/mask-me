import { describe, expect, it } from 'vitest';
import { projectFaceLandmarks } from '../../src/lib/rendering/projectFaceLandmarks';

describe('projectFaceLandmarks', () => {
	it('keeps the image center at the world center', () => {
		const target = new Float32Array(3);
		projectFaceLandmarks([{ x: 0.5, y: 0.5, z: 0, visibility: 1 }], target, {
			cameraDistance: 5,
			verticalFovRadians: Math.PI / 4,
			viewportWidth: 1280,
			viewportHeight: 720,
			videoWidth: 1280,
			videoHeight: 720
		});
		expect(Array.from(target)).toEqual([0, 0, 0]);
	});

	it('mirrors x and preserves screen position when depth changes', () => {
		const near = new Float32Array(3);
		const far = new Float32Array(3);
		const options = {
			cameraDistance: 5,
			verticalFovRadians: Math.PI / 4,
			viewportWidth: 1000,
			viewportHeight: 1000,
			videoWidth: 1000,
			videoHeight: 1000
		};
		projectFaceLandmarks([{ x: 0.25, y: 0.5, z: 0, visibility: 1 }], near, options);
		projectFaceLandmarks([{ x: 0.25, y: 0.5, z: -0.1, visibility: 1 }], far, options);
		expect(near[0]).toBeGreaterThan(0);
		expect(far[0]).toBeLessThan(near[0]);
		expect(far[2]).toBeGreaterThan(0);
	});
});
