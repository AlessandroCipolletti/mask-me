import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { FACE_INDICES, FACE_UVS } from '$lib/rendering/faceTopology';

type Point = readonly [number, number];

export interface WarpView {
	image: CanvasImageSource;
	width: number;
	height: number;
	landmarks: readonly NormalizedLandmark[];
	opacityForTriangle?: (uvCentroid: Point) => number;
}

export function affineTransform(
	source: readonly [Point, Point, Point],
	destination: readonly [Point, Point, Point]
) {
	const [[x0, y0], [x1, y1], [x2, y2]] = source;
	const [[u0, v0], [u1, v1], [u2, v2]] = destination;
	const determinant = x0 * (y1 - y2) + x1 * (y2 - y0) + x2 * (y0 - y1);
	if (Math.abs(determinant) < 1e-8) return null;

	return {
		a: (u0 * (y1 - y2) + u1 * (y2 - y0) + u2 * (y0 - y1)) / determinant,
		b: (v0 * (y1 - y2) + v1 * (y2 - y0) + v2 * (y0 - y1)) / determinant,
		c: (u0 * (x2 - x1) + u1 * (x0 - x2) + u2 * (x1 - x0)) / determinant,
		d: (v0 * (x2 - x1) + v1 * (x0 - x2) + v2 * (x1 - x0)) / determinant,
		e:
			(u0 * (x1 * y2 - x2 * y1) + u1 * (x2 * y0 - x0 * y2) + u2 * (x0 * y1 - x1 * y0)) /
			determinant,
		f:
			(v0 * (x1 * y2 - x2 * y1) + v1 * (x2 * y0 - x0 * y2) + v2 * (x0 * y1 - x1 * y0)) / determinant
	};
}

function expandedTriangle(
	points: readonly [Point, Point, Point],
	pixels: number
): [Point, Point, Point] {
	const centerX = (points[0][0] + points[1][0] + points[2][0]) / 3;
	const centerY = (points[0][1] + points[1][1] + points[2][1]) / 3;
	return points.map(([x, y]) => {
		const length = Math.hypot(x - centerX, y - centerY) || 1;
		return [x + ((x - centerX) / length) * pixels, y + ((y - centerY) / length) * pixels];
	}) as unknown as [Point, Point, Point];
}

/**
 * Draw one source triangle into the destination triangle it maps to.
 *
 * The clip is grown by a fraction of a pixel so neighbouring triangles overlap instead of
 * leaving a hairline of background between them.
 */
export function drawWarpedTriangle(
	context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
	image: CanvasImageSource,
	source: readonly [Point, Point, Point],
	destination: readonly [Point, Point, Point]
): void {
	const transform = affineTransform(source, destination);
	if (!transform) return;

	const clip = expandedTriangle(destination, 0.7);
	context.save();
	context.beginPath();
	context.moveTo(clip[0][0], clip[0][1]);
	context.lineTo(clip[1][0], clip[1][1]);
	context.lineTo(clip[2][0], clip[2][1]);
	context.closePath();
	context.clip();
	context.setTransform(
		transform.a,
		transform.b,
		transform.c,
		transform.d,
		transform.e,
		transform.f
	);
	context.drawImage(image, 0, 0);
	context.restore();
}

function createCanvas(size: number): OffscreenCanvas | HTMLCanvasElement {
	if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size, size);
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;
	return canvas;
}

export async function canvasToPng(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<Blob> {
	if (canvas instanceof OffscreenCanvas) return canvas.convertToBlob({ type: 'image/png' });
	return new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('Could not encode texture.'))),
			'image/png'
		);
	});
}

export function warpViewsToCanonicalAtlas(
	views: readonly WarpView[],
	size = 2048
): OffscreenCanvas | HTMLCanvasElement {
	const canvas = createCanvas(size);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('Canvas 2D is unavailable.');
	context.clearRect(0, 0, size, size);
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';

	for (const view of views) {
		for (let offset = 0; offset < FACE_INDICES.length; offset += 3) {
			const indices = [
				FACE_INDICES[offset],
				FACE_INDICES[offset + 1],
				FACE_INDICES[offset + 2]
			] as const;
			const source = indices.map((index) => [
				view.landmarks[index].x * view.width,
				view.landmarks[index].y * view.height
			]) as unknown as [Point, Point, Point];
			const destination = indices.map((index) => [
				FACE_UVS[index * 2] * size,
				FACE_UVS[index * 2 + 1] * size
			]) as unknown as [Point, Point, Point];
			const transform = affineTransform(source, destination);
			if (!transform) continue;

			const centroid: Point = [
				(destination[0][0] + destination[1][0] + destination[2][0]) / (3 * size),
				(destination[0][1] + destination[1][1] + destination[2][1]) / (3 * size)
			];
			const alpha = view.opacityForTriangle?.(centroid) ?? 1;
			if (alpha <= 0) continue;

			const clip = expandedTriangle(destination, 0.7);
			context.save();
			context.globalAlpha = Math.min(1, alpha);
			context.beginPath();
			context.moveTo(clip[0][0], clip[0][1]);
			context.lineTo(clip[1][0], clip[1][1]);
			context.lineTo(clip[2][0], clip[2][1]);
			context.closePath();
			context.clip();
			context.setTransform(
				transform.a,
				transform.b,
				transform.c,
				transform.d,
				transform.e,
				transform.f
			);
			context.drawImage(view.image, 0, 0);
			context.restore();
		}
	}

	return canvas;
}
