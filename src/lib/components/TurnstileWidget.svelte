<script lang="ts">
	import { env } from '$env/dynamic/public';
	import { onMount } from 'svelte';

	let { onToken } = $props<{ onToken: (token: string) => void }>();
	let container = $state<HTMLDivElement>();
	const siteKey = env.PUBLIC_TURNSTILE_SITE_KEY ?? '';

	type TurnstileApi = {
		render: (
			element: HTMLElement,
			options: { sitekey: string; theme: 'dark'; callback: (token: string) => void }
		) => string;
		remove: (widgetId: string) => void;
	};

	onMount(() => {
		if (!siteKey) return;
		let widgetId: string | null = null;
		let cancelled = false;
		const scriptId = 'cloudflare-turnstile-script';
		if (!document.getElementById(scriptId)) {
			const script = document.createElement('script');
			script.id = scriptId;
			script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
			script.async = true;
			script.defer = true;
			document.head.append(script);
		}

		const render = () => {
			const turnstile = (window as typeof window & { turnstile?: TurnstileApi }).turnstile;
			if (!turnstile || cancelled || widgetId) return;
			if (!container) return;
			widgetId = turnstile.render(container, {
				sitekey: siteKey,
				theme: 'dark',
				callback: onToken
			});
		};
		const timer = window.setInterval(render, 100);
		render();

		return () => {
			cancelled = true;
			window.clearInterval(timer);
			const turnstile = (window as typeof window & { turnstile?: TurnstileApi }).turnstile;
			if (widgetId && turnstile) turnstile.remove(widgetId);
		};
	});
</script>

{#if siteKey}
	<div bind:this={container} class="mt-2"></div>
{/if}
