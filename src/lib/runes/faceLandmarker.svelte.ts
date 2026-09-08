import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { FaceLandmarkRef } from '$lib/types';

const VISION_BASE_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';

export class FaceLandmarkerService {
	modelLoaded = $state(false);
	error = $state<string | null>(null);
	landmarksRef: FaceLandmarkRef = { current: null, sequence: 0, timestamp: 0 };

	private faceLandmarker: FaceLandmarker | null = null;
	private requestRef: number = 0;
	private lastVideoTime = -1;

	async init() {
		try {
			const filesetResolver = await FilesetResolver.forVisionTasks(VISION_BASE_URL);
			const options = {
				baseOptions: {
					modelAssetPath:
						'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
					delegate: 'GPU' as const
				},
				outputFaceBlendshapes: true,
				outputFacialTransformationMatrixes: true,
				runningMode: 'VIDEO' as const,
				numFaces: 1
			};

			try {
				this.faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, options);
			} catch {
				this.faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
					...options,
					baseOptions: { ...options.baseOptions, delegate: 'CPU' }
				});
			}
			this.modelLoaded = true;
		} catch (err) {
			console.error(err);
			this.error = 'Failed to load Face Tracking model.';
		}
	}

	startPrediction(videoElement: HTMLVideoElement) {
		this.stopPrediction();
		this.lastVideoTime = -1;

		const predict = () => {
			if (
				this.faceLandmarker &&
				videoElement.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
				videoElement.currentTime !== this.lastVideoTime
			) {
				try {
					const timestamp = performance.now();
					this.landmarksRef.current = this.faceLandmarker.detectForVideo(videoElement, timestamp);
					this.landmarksRef.sequence += 1;
					this.landmarksRef.timestamp = timestamp;
					this.lastVideoTime = videoElement.currentTime;
				} catch (err) {
					console.error(err);
					this.error = 'Face tracking stopped unexpectedly.';
				}
			}
			this.requestRef = requestAnimationFrame(predict);
		};
		predict();
	}

	stopPrediction() {
		if (this.requestRef) cancelAnimationFrame(this.requestRef);
		this.requestRef = 0;
	}

	destroy() {
		this.stopPrediction();
		this.faceLandmarker?.close();
	}
}
