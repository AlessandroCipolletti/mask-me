import cloudflare from '@sveltejs/adapter-cloudflare';
import staticAdapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

const isCloudflare = process.env.DEPLOY_TARGET === 'cloudflare';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),

	kit: {
		adapter: isCloudflare
			? cloudflare()
			: staticAdapter({
					pages: 'build',
					assets: 'build',
					fallback: '200.html',
					strict: false
				})
	}
};

export default config;
