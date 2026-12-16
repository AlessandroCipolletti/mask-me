<script lang="ts">
	import { onDestroy } from 'svelte';
	import { T, useTask, useThrelte } from '@threlte/core';
	import * as THREE from 'three';
	import type { FaceLandmarkRef } from '$lib/types';
	import { projectFaceLandmarks } from './projectFaceLandmarks';
	import { normalizedMouthAperture } from '$lib/character-processing/qualityGates';
	import { FACE_VERTEX_COUNT } from './faceTopology';
	import {
		INNER_LIP_RING,
		MOUTH_INDICES,
		MOUTH_UVS,
		MOUTH_VERTEX_COUNT,
		updateMouthCavity
	} from './mouthTopology';

	let { landmarkRef, videoElement, textureUrl } = $props<{
		landmarkRef: FaceLandmarkRef;
		videoElement: HTMLVideoElement;
		textureUrl: string | null;
	}>();

	/** How deep the cavity runs, relative to how far the lips have parted. */
	const DEPTH_PER_APERTURE = 1.35;

	/** Deepest the cavity may go, relative to the width of the mouth. */
	const MAX_DEPTH_RATIO = 0.62;

	const LIP_CORNERS = [78, 308] as const;

	const { camera, renderer, size } = useThrelte();
	const projectedFace = new Float32Array(FACE_VERTEX_COUNT * 3);
	const positions = new Float32Array(MOUTH_VERTEX_COUNT * 3);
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

	function lipGap(): number {
		let widest = 0;
		let tallest = 0;
		const left = LIP_CORNERS[0] * 3;
		const rightCorner = LIP_CORNERS[1] * 3;
		widest = Math.hypot(
			projectedFace[left] - projectedFace[rightCorner],
			projectedFace[left + 1] - projectedFace[rightCorner + 1],
			projectedFace[left + 2] - projectedFace[rightCorner + 2]
		);

		// The ring starts at the middle of the lower lip and runs all the way round, so the
		// point facing any given one is exactly half a loop away. The opening is the widest
		// of those spans.
		const half = INNER_LIP_RING.length / 2;
		for (let index = 0; index < half; index += 1) {
			const upper = INNER_LIP_RING[index] * 3;
			const lower = INNER_LIP_RING[index + half] * 3;
			tallest = Math.max(
				tallest,
				Math.hypot(
					projectedFace[upper] - projectedFace[lower],
					projectedFace[upper + 1] - projectedFace[lower + 1],
					projectedFace[upper + 2] - projectedFace[lower + 2]
				)
			);
		}
		return Math.min(tallest * DEPTH_PER_APERTURE, widest * MAX_DEPTH_RATIO);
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
			loaded.anisotropy = renderer?.capabilities.getMaxAnisotropy() ?? 8;
			loaded.minFilter = THREE.LinearMipmapLinearFilter;
			loaded.magFilter = THREE.LinearFilter;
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

	// Without a character the cavity still runs, just unpainted: the plain mask has the same
	// hole between its lips and a dark recess behind it beats a window onto the real mouth.
	$effect(() => {
		if (material) material.color.set(textureUrl ? '#ffffff' : '#160806');
	});

	useTask(() => {
		const face = landmarkRef.current?.faceLandmarks[0];
		if (!face || !geometry || !mesh) {
			if (mesh) mesh.visible = false;
			return;
		}
		if (lastSequence === landmarkRef.sequence) return;
		lastSequence = landmarkRef.sequence;

		const aperture = normalizedMouthAperture(face);
		mesh.visible = aperture > 0.02 || jawOpenScore() > 0.05;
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

		updateMouthCavity(projectedFace, lipGap(), positions);
		(geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
	});

	onDestroy(() => {
		texture?.dispose();
		geometry?.dispose();
		material?.dispose();
	});
</script>

<T.Mesh bind:ref={mesh} renderOrder={0} frustumCulled={false}>
	<T.BufferGeometry bind:ref={geometry}>
		<T.BufferAttribute
			args={[positions, 3]}
			attach="attributes.position"
			count={MOUTH_VERTEX_COUNT}
			itemSize={3}
			usage={THREE.DynamicDrawUsage}
		/>
		<T.BufferAttribute
			args={[MOUTH_UVS, 2]}
			attach="attributes.uv"
			count={MOUTH_VERTEX_COUNT}
			itemSize={2}
		/>
		<T.BufferAttribute
			args={[MOUTH_INDICES, 1]}
			attach="index"
			count={MOUTH_INDICES.length}
			itemSize={1}
		/>
	</T.BufferGeometry>
	<!--
		The cavity is real geometry sunk behind the lips, so it can be opaque and let the
		depth buffer decide what the mask hides. A back-facing polygon offset keeps the rim,
		which is coplanar with the hole it seals, from fighting the face for the same pixels.
	-->
	<T.MeshBasicMaterial
		bind:ref={material}
		color="#ffffff"
		side={THREE.DoubleSide}
		toneMapped={false}
		polygonOffset={true}
		polygonOffsetFactor={1}
		polygonOffsetUnits={1}
	/>
</T.Mesh>
