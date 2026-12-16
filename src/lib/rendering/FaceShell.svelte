<script lang="ts">
	import { onDestroy } from 'svelte';
	import { T, useTask, useThrelte } from '@threlte/core';
	import * as THREE from 'three';
	import type { FaceLandmarkRef } from '$lib/types';
	import { FACE_VERTEX_COUNT } from './faceTopology';
	import { computeHeadBasis, createHeadBasis } from './headAlignment';
	import {
		FACE_INDEX_COUNT,
		HEAD_INDICES,
		HEAD_UVS,
		HEAD_VERTEX_COUNT,
		SKULL_INDEX_COUNT,
		updateSkullSurface
	} from './headTopology';
	import { projectFaceLandmarks } from './projectFaceLandmarks';

	let { landmarkRef, videoElement, textureUrl, headTextureUrl } = $props<{
		landmarkRef: FaceLandmarkRef;
		videoElement: HTMLVideoElement;
		textureUrl: string | null;
		headTextureUrl: string | null;
	}>();

	const SIZE_SMOOTHING = 0.72;

	const { camera, renderer, size } = useThrelte();
	const positions = new Float32Array(HEAD_VERTEX_COUNT * 3);
	const basis = createHeadBasis();

	function litMaterial(transparent: boolean): THREE.MeshPhysicalMaterial {
		return new THREE.MeshPhysicalMaterial({
			color: 0x000000,
			roughness: 1,
			metalness: 0,
			clearcoat: 0.5,
			flatShading: true,
			side: THREE.DoubleSide,
			transparent
		});
	}

	function unlitMaterial(transparent: boolean): THREE.MeshBasicMaterial {
		const material = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			side: THREE.DoubleSide,
			transparent
		});
		material.toneMapped = false;
		return material;
	}

	const faceLit = litMaterial(true);
	const faceUnlit = unlitMaterial(true);
	const skullLit = litMaterial(false);
	const skullUnlit = unlitMaterial(true);
	skullUnlit.alphaTest = 0.35;

	let mesh = $state<THREE.Mesh>();
	let geometry = $state<THREE.BufferGeometry>();
	let faceTexture: THREE.Texture | null = null;
	let skullTexture: THREE.Texture | null = null;
	let lastSequence = -1;
	let skullReady = false;

	function loadTexture(
		url: string,
		onReady: (texture: THREE.Texture) => void,
		wrapHorizontally = false
	): () => void {
		let cancelled = false;
		new THREE.TextureLoader().load(
			url,
			(loaded) => {
				if (cancelled) {
					loaded.dispose();
					return;
				}
				loaded.flipY = false;
				loaded.colorSpace = THREE.SRGBColorSpace;
				loaded.anisotropy = renderer?.capabilities.getMaxAnisotropy() ?? 8;
				loaded.minFilter = THREE.LinearMipmapLinearFilter;
				loaded.magFilter = THREE.LinearFilter;
				loaded.generateMipmaps = true;
				if (wrapHorizontally) loaded.wrapS = THREE.RepeatWrapping;
				onReady(loaded);
			},
			undefined,
			() => {
				if (!cancelled) console.error(`Failed to load character texture: ${url}`);
			}
		);
		return () => {
			cancelled = true;
		};
	}

	$effect(() => {
		if (!mesh) return;
		mesh.material = [textureUrl ? faceUnlit : faceLit, headTextureUrl ? skullUnlit : skullLit];
	});

	$effect(() => {
		if (!geometry) return;
		geometry.clearGroups();
		geometry.addGroup(0, FACE_INDEX_COUNT, 0);
		geometry.addGroup(FACE_INDEX_COUNT, SKULL_INDEX_COUNT, 1);
	});

	$effect(() => {
		const url = textureUrl;
		const previous = faceTexture;
		if (!url) {
			faceTexture = null;
			faceUnlit.map = null;
			faceUnlit.needsUpdate = true;
			previous?.dispose();
			return;
		}
		return loadTexture(url, (loaded) => {
			faceTexture = loaded;
			faceUnlit.map = loaded;
			faceUnlit.needsUpdate = true;
			previous?.dispose();
		});
	});

	$effect(() => {
		const url = headTextureUrl;
		const previous = skullTexture;
		if (!url) {
			skullTexture = null;
			skullUnlit.map = null;
			skullUnlit.needsUpdate = true;
			previous?.dispose();
			return;
		}
		return loadTexture(
			url,
			(loaded) => {
				skullTexture = loaded;
				skullUnlit.map = loaded;
				skullUnlit.needsUpdate = true;
				previous?.dispose();
			},
			true
		);
	});

	useTask(() => {
		const face = landmarkRef.current?.faceLandmarks[0];
		if (!face || !geometry || !mesh) {
			if (mesh) mesh.visible = false;
			return;
		}
		if (lastSequence === landmarkRef.sequence) return;
		lastSequence = landmarkRef.sequence;

		const activeCamera = $camera as THREE.PerspectiveCamera;
		projectFaceLandmarks(face, positions, {
			cameraDistance: activeCamera.position.z,
			verticalFovRadians: THREE.MathUtils.degToRad(activeCamera.fov),
			viewportWidth: $size.width,
			viewportHeight: $size.height,
			videoWidth: videoElement.videoWidth,
			videoHeight: videoElement.videoHeight,
			vertexCount: FACE_VERTEX_COUNT
		});

		const previousRight = basis.radiusRight;
		const previousUp = basis.radiusUp;
		const previousForward = basis.radiusForward;

		if (computeHeadBasis(positions, basis)) {
			if (skullReady) {
				const keep = SIZE_SMOOTHING;
				basis.radiusRight = previousRight * keep + basis.radiusRight * (1 - keep);
				basis.radiusUp = previousUp * keep + basis.radiusUp * (1 - keep);
				basis.radiusForward = previousForward * keep + basis.radiusForward * (1 - keep);
			}

			updateSkullSurface(positions, basis);
			skullReady = true;
		}

		mesh.visible = skullReady;
		if (!skullReady) return;

		(geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
		if (!textureUrl || !headTextureUrl) geometry.computeVertexNormals();
	});

	onDestroy(() => {
		faceTexture?.dispose();
		skullTexture?.dispose();
		geometry?.dispose();
		faceLit.dispose();
		faceUnlit.dispose();
		skullLit.dispose();
		skullUnlit.dispose();
	});
</script>

<T.Mesh bind:ref={mesh} renderOrder={1} frustumCulled={false}>
	<T.BufferGeometry bind:ref={geometry}>
		<T.BufferAttribute
			args={[positions, 3]}
			attach="attributes.position"
			count={HEAD_VERTEX_COUNT}
			itemSize={3}
			usage={THREE.DynamicDrawUsage}
		/>
		<T.BufferAttribute
			args={[HEAD_UVS, 2]}
			attach="attributes.uv"
			count={HEAD_VERTEX_COUNT}
			itemSize={2}
		/>
		<T.BufferAttribute
			args={[HEAD_INDICES, 1]}
			attach="index"
			count={HEAD_INDICES.length}
			itemSize={1}
		/>
	</T.BufferGeometry>
</T.Mesh>
