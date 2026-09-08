<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { FaceLandmarkerService } from '$lib/runes/faceLandmarker.svelte';
	import StatusOverlay from '$lib/components/StatusOverlay.svelte';
	import Webcam from '$lib/components/Webcam.svelte';
	import Scene from '$lib/components/Scene.svelte';
	import CharacterControls from '$lib/components/CharacterControls.svelte';
	import { characterState } from '$lib/runes/characterState.svelte';
	import { generationState } from '$lib/runes/generationState.svelte';
	import {
		buildCharacterPackage,
		exportCharacterZip,
		importCharacterZip
	} from '$lib/character-package';
	import { activateCharacterPackage } from '$lib/character-package/runtime';

	const faceService = new FaceLandmarkerService();

	let videoElement = $state<HTMLVideoElement>();
	let cameraReady = $state(false);
	let cameraError = $state<string | null>(null);
	let packageBusy = $state(false);
	let packageProgress = $state('');
	let packageError = $state<string | null>(null);
	let turnstileToken = $state('');
	let turnstileVersion = $state(0);

	onMount(async () => {
		await faceService.init();
	});

	onDestroy(() => {
		faceService.destroy();
	});

	function handleCameraReady() {
		cameraReady = true;
		if (videoElement) {
			faceService.startPrediction(videoElement);
		}
	}

	function handleCameraError(msg: string) {
		cameraError = msg;
	}

	async function handleGenerate(description: string) {
		packageError = null;
		const generated = await generationState.run(description, turnstileToken);
		turnstileToken = '';
		turnstileVersion += 1;
		if (!generated) return;

		packageBusy = true;
		packageProgress = 'Preparing character';
		try {
			const characterPackage = await buildCharacterPackage(generated);
			const zip = await exportCharacterZip(characterPackage);
			activateCharacterPackage(characterPackage, zip);
			packageProgress = 'Ready';
		} catch (error) {
			packageError = error instanceof Error ? error.message : 'Could not prepare the character.';
			packageProgress = '';
		} finally {
			packageBusy = false;
		}
	}

	async function handleImport(file: File) {
		packageError = null;
		packageBusy = true;
		packageProgress = 'Validating character package';
		try {
			const result = await importCharacterZip(file);
			if (result.status === 'unsupported') {
				throw new Error(
					`Character package version ${result.version} is newer than supported version ${result.supportedVersion}.`
				);
			}
			if (result.status === 'corrupt') {
				throw new Error(result.issues.map((issue) => issue.message).join(' '));
			}
			activateCharacterPackage(result.package, file);
			packageProgress = 'Ready';
		} catch (error) {
			packageError = error instanceof Error ? error.message : 'Could not import the character.';
			packageProgress = '';
		} finally {
			packageBusy = false;
		}
	}

	function handleDownload() {
		const blob = characterState.active.downloadBlob;
		if (!blob) return;
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `${characterState.active.displayName.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'character'}.zip`;
		link.click();
		window.setTimeout(() => URL.revokeObjectURL(url), 0);
	}

	let combinedError = $derived(faceService.error || cameraError);
	let loading = $derived(!faceService.modelLoaded || !cameraReady);
	let busy = $derived(generationState.busy || packageBusy);
	let operationProgress = $derived(packageProgress || generationState.progress);
	let operationError = $derived(packageError || generationState.error);
</script>

<div class="relative h-screen w-full overflow-hidden bg-black text-white antialiased">
	<div class="absolute inset-0 z-0">
		<Webcam bind:videoElement onCameraReady={handleCameraReady} onError={handleCameraError} />
		<Scene landmarkRef={faceService.landmarksRef} {videoElement} {cameraReady} />
	</div>

	<CharacterControls
		{busy}
		canDownload={Boolean(characterState.active.downloadBlob)}
		progress={operationProgress}
		error={operationError}
		onGenerate={(description) => void handleGenerate(description)}
		onCancel={() => generationState.cancel()}
		onImport={(file) => void handleImport(file)}
		onDownload={handleDownload}
		onTurnstileToken={(token) => (turnstileToken = token)}
		{turnstileVersion}
	/>
	<StatusOverlay {loading} error={combinedError} />
</div>
