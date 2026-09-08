import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { ReferencePose, DetectedReference } from './types';
import { validateReferenceLandmarks, yawFromMatrix } from './qualityGates';

const VISION_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const FACE_MODEL_URL =
	'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export class ReferenceImageLandmarker {
	private landmarker: FaceLandmarker | null = null;

	async init(): Promise<void> {
		if (this.landmarker) return;
		try {
			const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);
			this.landmarker = await FaceLandmarker.createFromOptions(vision, {
				baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'CPU' },
				runningMode: 'IMAGE',
				numFaces: 1,
				outputFaceBlendshapes: true,
				outputFacialTransformationMatrixes: true
			});
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Unknown MediaPipe error';
			throw new Error(`Face detection could not start for the generated images. ${message}`);
		}
	}

	async detect(blob: Blob, pose: ReferencePose): Promise<DetectedReference> {
		await this.init();
		const image = await createImageBitmap(blob);
		const result = this.landmarker?.detect(image);
		const landmarks = result?.faceLandmarks[0];
		if (!landmarks) {
			image.close();
			throw new Error(`No compatible face was detected in ${pose}.`);
		}

		const quality = validateReferenceLandmarks(landmarks, pose);
		if (!quality.ok) {
			image.close();
			throw new Error(`${pose}: ${quality.errors.join(' ')}`);
		}

		const matrixData = result.facialTransformationMatrixes[0]?.data;
		const matrix = matrixData ? Array.from(matrixData) : null;
		return {
			pose,
			image,
			landmarks: landmarks.slice(0, 468),
			matrix,
			yawDegrees: yawFromMatrix(matrix),
			mouthAperture: quality.mouthAperture
		};
	}

	close(): void {
		this.landmarker?.close();
		this.landmarker = null;
	}
}
