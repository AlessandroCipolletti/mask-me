<script lang="ts">
	import type { FaceLandmarkRef } from '$lib/types';
	import FaceShell from './FaceShell.svelte';
	import MouthRenderer from './MouthRenderer.svelte';

	let { landmarkRef, videoElement, faceTextureUrl, mouthTextureUrl, headTextureUrl } = $props<{
		landmarkRef: FaceLandmarkRef;
		videoElement: HTMLVideoElement;
		faceTextureUrl: string | null;
		mouthTextureUrl: string | null;
		headTextureUrl: string | null;
	}>();
</script>

<MouthRenderer {landmarkRef} {videoElement} textureUrl={mouthTextureUrl} />
<FaceShell {landmarkRef} {videoElement} {headTextureUrl} textureUrl={faceTextureUrl} />
