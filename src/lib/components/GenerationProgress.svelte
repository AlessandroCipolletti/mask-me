<script lang="ts">
	let { message, error = null } = $props<{ message: string; error?: string | null }>();
</script>

{#if error}
	<p class="text-sm text-red-200" role="alert">{error}</p>
{:else if message}
	<div class="flex items-center gap-2 text-sm text-white/75" aria-live="polite">
		<span class="h-2 w-2 animate-pulse rounded-full bg-white/70"></span>
		<span>{message}</span>
	</div>
{/if}
