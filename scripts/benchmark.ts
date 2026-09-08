import { performance } from 'node:perf_hooks';
import { projectFaceLandmarks } from '../src/lib/rendering/projectFaceLandmarks';

const landmarks = Array.from({ length: 468 }, (_, index) => ({
	x: (index % 26) / 25,
	y: Math.floor(index / 26) / 17,
	z: (index % 7) * 0.001,
	visibility: 1
}));
const positions = new Float32Array(468 * 3);
const options = {
	cameraDistance: 5,
	verticalFovRadians: (75 * Math.PI) / 180,
	videoWidth: 1920,
	videoHeight: 1080,
	viewportWidth: 1920,
	viewportHeight: 1080
};

for (let index = 0; index < 1_000; index += 1) {
	projectFaceLandmarks(landmarks, positions, options);
}

const iterations = 20_000;
const startedAt = performance.now();
for (let index = 0; index < iterations; index += 1) {
	projectFaceLandmarks(landmarks, positions, options);
}
const elapsed = performance.now() - startedAt;
const averageFrameMs = elapsed / iterations;

console.log(
	JSON.stringify(
		{
			operation: 'project-468-landmark-frame',
			iterations,
			averageFrameMs: Number(averageFrameMs.toFixed(4)),
			framesPerSecond: Math.round(1000 / averageFrameMs)
		},
		null,
		2
	)
);

if (averageFrameMs > 1) {
	throw new Error(`Projection regression: ${averageFrameMs.toFixed(3)}ms exceeds the 1ms budget.`);
}
