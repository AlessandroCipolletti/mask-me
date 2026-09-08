<script lang="ts">
	import { onDestroy } from 'svelte';
	import { T, useTask, useThrelte } from '@threlte/core';
	import * as THREE from 'three';
	import type { FaceLandmarkRef } from '$lib/types';
	import { FACE_INDICES, FACE_UVS, FACE_VERTEX_COUNT } from './faceTopology';
	import { projectFaceLandmarks } from './projectFaceLandmarks';

	let { landmarkRef, videoElement, textureUrl } = $props<{
		landmarkRef: FaceLandmarkRef;
		videoElement: HTMLVideoElement;
		textureUrl: string | null;
	}>();

	const { camera, size } = useThrelte();
	const positions = new Float32Array(FACE_VERTEX_COUNT * 3);
	let mesh = $state<THREE.Mesh>();
	let geometry = $state<THREE.BufferGeometry>();
	let material = $state<THREE.MeshPhysicalMaterial>();
	let texture: THREE.Texture | null = null;
	let lastSequence = -1;

	$effect(() => {
		const url = textureUrl;
		let cancelled = false;
		const previous = texture;

		if (!url) {
			texture = null;
			if (material) {
				material.map = null;
				material.color.set('#000000');
				material.roughness = 1;
				material.metalness = 0;
				material.flatShading = true;
				material.needsUpdate = true;
			}
			previous?.dispose();
			return;
		}

		new THREE.TextureLoader().load(
			url,
			(loaded) => {
				if (cancelled) {
					loaded.dispose();
					return;
				}
				loaded.flipY = false;
				loaded.colorSpace = THREE.SRGBColorSpace;
				texture = loaded;
				if (material) {
					material.map = loaded;
					material.color.set('#ffffff');
					material.flatShading = false;
					material.needsUpdate = true;
				}
				previous?.dispose();
			},
			undefined,
			() => {
				if (!cancelled) console.error('Failed to load character face texture.');
			}
		);

		return () => {
			cancelled = true;
		};
	});

	useTask(() => {
		const face = landmarkRef.current?.faceLandmarks[0];
		if (!face || !geometry || !mesh) {
			if (mesh) mesh.visible = false;
			return;
		}
		mesh.visible = true;
		if (lastSequence === landmarkRef.sequence) return;
		lastSequence = landmarkRef.sequence;

		const activeCamera = $camera as THREE.PerspectiveCamera;
		projectFaceLandmarks(face, positions, {
			cameraDistance: activeCamera.position.z,
			verticalFovRadians: THREE.MathUtils.degToRad(activeCamera.fov),
			viewportWidth: $size.width,
			viewportHeight: $size.height,
			videoWidth: videoElement.videoWidth,
			videoHeight: videoElement.videoHeight
		});

		const positionAttribute = geometry.getAttribute('position') as THREE.BufferAttribute;
		positionAttribute.needsUpdate = true;
		geometry.computeVertexNormals();
	});

	onDestroy(() => {
		texture?.dispose();
		geometry?.dispose();
		material?.dispose();
	});
</script>

<T.Mesh bind:ref={mesh} renderOrder={1}>
	<T.BufferGeometry bind:ref={geometry}>
		<T.BufferAttribute
			args={[positions, 3]}
			attach="attributes.position"
			count={FACE_VERTEX_COUNT}
			itemSize={3}
			usage={THREE.DynamicDrawUsage}
		/>
		<T.BufferAttribute
			args={[FACE_UVS, 2]}
			attach="attributes.uv"
			count={FACE_VERTEX_COUNT}
			itemSize={2}
		/>
		<T.BufferAttribute
			args={[FACE_INDICES, 1]}
			attach="index"
			count={FACE_INDICES.length}
			itemSize={1}
		/>
	</T.BufferGeometry>
	<T.MeshPhysicalMaterial
		bind:ref={material}
		color="#000000"
		roughness={1}
		metalness={0}
		clearcoat={0.5}
		flatShading={!textureUrl}
		side={THREE.DoubleSide}
		transparent={true}
	/>
</T.Mesh>
