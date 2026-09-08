<script lang="ts">
	import { onDestroy } from 'svelte';
	import { T, useTask, useThrelte } from '@threlte/core';
	import * as THREE from 'three';
	import type { FaceLandmarkRef } from '$lib/types';
	import { projectFaceLandmarks } from './projectFaceLandmarks';
	import { normalizedMouthAperture } from '$lib/character-processing/qualityGates';
	import { FACE_VERTEX_COUNT } from './faceTopology';

	let { landmarkRef, videoElement, textureUrl } = $props<{
		landmarkRef: FaceLandmarkRef;
		videoElement: HTMLVideoElement;
		textureUrl: string | null;
	}>();

	const { camera, size } = useThrelte();
	const projectedFace = new Float32Array(FACE_VERTEX_COUNT * 3);
	const positions = new Float32Array(5 * 3);
	const uvs = new Float32Array([0, 0.5, 0.5, 0, 1, 0.5, 0.5, 1, 0.5, 0.5]);
	const indices = new Uint16Array([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
	const mouthLandmarks = [78, 13, 308, 14] as const;
	let mesh = $state<THREE.Mesh>();
	let geometry = $state<THREE.BufferGeometry>();
	let material = $state<THREE.MeshBasicMaterial>();
	let texture: THREE.Texture | null = null;
	let lastSequence = -1;

	function jawOpenScore(): number {
		const categories = landmarkRef.current?.faceBlendshapes[0]?.categories ?? [];
		return (
			categories.find(
				(category: { categoryName: string; score: number }) => category.categoryName === 'jawOpen'
			)?.score ?? 0
		);
	}

	$effect(() => {
		const url = textureUrl;
		let cancelled = false;
		const previous = texture;
		if (!url) {
			texture = null;
			if (material) material.map = null;
			previous?.dispose();
			return;
		}

		new THREE.TextureLoader().load(url, (loaded) => {
			if (cancelled) {
				loaded.dispose();
				return;
			}
			loaded.flipY = false;
			loaded.colorSpace = THREE.SRGBColorSpace;
			texture = loaded;
			if (material) {
				material.map = loaded;
				material.needsUpdate = true;
			}
			previous?.dispose();
		});
		return () => {
			cancelled = true;
		};
	});

	useTask(() => {
		const face = landmarkRef.current?.faceLandmarks[0];
		if (!face || !geometry || !mesh || !textureUrl) {
			if (mesh) mesh.visible = false;
			return;
		}
		if (lastSequence === landmarkRef.sequence) return;
		lastSequence = landmarkRef.sequence;

		const aperture = normalizedMouthAperture(face);
		mesh.visible = aperture > 0.025 || jawOpenScore() > 0.06;
		if (!mesh.visible) return;

		const activeCamera = $camera as THREE.PerspectiveCamera;
		projectFaceLandmarks(face, projectedFace, {
			cameraDistance: activeCamera.position.z,
			verticalFovRadians: THREE.MathUtils.degToRad(activeCamera.fov),
			viewportWidth: $size.width,
			viewportHeight: $size.height,
			videoWidth: videoElement.videoWidth,
			videoHeight: videoElement.videoHeight
		});

		for (let index = 0; index < mouthLandmarks.length; index += 1) {
			const sourceOffset = mouthLandmarks[index] * 3;
			const targetOffset = index * 3;
			positions[targetOffset] = projectedFace[sourceOffset];
			positions[targetOffset + 1] = projectedFace[sourceOffset + 1];
			positions[targetOffset + 2] = projectedFace[sourceOffset + 2] - 0.035;
		}
		positions[12] = (positions[0] + positions[3] + positions[6] + positions[9]) / 4;
		positions[13] = (positions[1] + positions[4] + positions[7] + positions[10]) / 4;
		positions[14] = (positions[2] + positions[5] + positions[8] + positions[11]) / 4 - 0.01;

		(geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
	});

	onDestroy(() => {
		texture?.dispose();
		geometry?.dispose();
		material?.dispose();
	});
</script>

<T.Mesh bind:ref={mesh} renderOrder={0}>
	<T.BufferGeometry bind:ref={geometry}>
		<T.BufferAttribute
			args={[positions, 3]}
			attach="attributes.position"
			count={5}
			itemSize={3}
			usage={THREE.DynamicDrawUsage}
		/>
		<T.BufferAttribute args={[uvs, 2]} attach="attributes.uv" count={5} itemSize={2} />
		<T.BufferAttribute args={[indices, 1]} attach="index" count={indices.length} itemSize={1} />
	</T.BufferGeometry>
	<T.MeshBasicMaterial
		bind:ref={material}
		color="#160806"
		side={THREE.DoubleSide}
		depthWrite={false}
		transparent={true}
	/>
</T.Mesh>
