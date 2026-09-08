<script lang="ts">
	import GenerationProgress from './GenerationProgress.svelte';
	import TurnstileWidget from './TurnstileWidget.svelte';

	let {
		busy,
		canDownload,
		progress,
		error,
		onGenerate,
		onCancel,
		onImport,
		onDownload,
		onTurnstileToken,
		turnstileVersion
	} = $props<{
		busy: boolean;
		canDownload: boolean;
		progress: string;
		error: string | null;
		onGenerate: (description: string) => void;
		onCancel: () => void;
		onImport: (file: File) => void;
		onDownload: () => void;
		onTurnstileToken: (token: string) => void;
		turnstileVersion: number;
	}>();

	let description = $state('');
	let fileInput: HTMLInputElement;

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const value = description.trim();
		if (value && !busy) onGenerate(value);
	}

	function handleFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (file) onImport(file);
		input.value = '';
	}
</script>

<section
	class="pointer-events-auto fixed right-3 bottom-3 left-3 z-40 mx-auto max-w-4xl rounded-2xl border border-white/15 bg-black/65 p-3 shadow-2xl backdrop-blur-xl md:bottom-5 md:p-4"
	aria-label="Character controls"
>
	<form class="grid gap-3 md:grid-cols-[1fr_auto] md:items-end" onsubmit={submit}>
		<label class="grid gap-2">
			<span class="sr-only">Describe your character</span>
			<textarea
				bind:value={description}
				rows="2"
				maxlength="1200"
				disabled={busy}
				placeholder="A cute orange cartoon cat with large green eyes, small triangular ears and a friendly expression."
				class="min-h-16 w-full resize-none rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/45 focus:border-white/45 disabled:opacity-60"
			></textarea>
		</label>

		<div class="flex flex-wrap gap-2 md:max-w-80 md:justify-end">
			<button
				type="button"
				onclick={() => fileInput.click()}
				disabled={busy}
				class="rounded-lg border border-white/20 px-3 py-2 text-sm font-medium hover:bg-white/10 disabled:opacity-50"
			>
				Import ZIP
			</button>
			<input
				bind:this={fileInput}
				type="file"
				accept=".zip,application/zip"
				class="hidden"
				onchange={handleFile}
			/>
			{#if canDownload}
				<button
					type="button"
					onclick={onDownload}
					class="rounded-lg border border-white/20 px-3 py-2 text-sm font-medium hover:bg-white/10"
				>
					Download
				</button>
			{/if}
			{#if busy}
				<button
					type="button"
					onclick={onCancel}
					class="rounded-lg bg-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/25"
				>
					Cancel
				</button>
			{:else}
				<button
					type="submit"
					disabled={!description.trim()}
					class="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-white/85 disabled:cursor-not-allowed disabled:opacity-40"
				>
					Generate
				</button>
			{/if}
		</div>
	</form>

	{#if progress || error}
		<div class="mt-3 border-t border-white/10 pt-3">
			<GenerationProgress message={progress} {error} />
		</div>
	{/if}
	{#key turnstileVersion}
		<TurnstileWidget onToken={onTurnstileToken} />
	{/key}
</section>
