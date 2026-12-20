// @ts-check
import { defineConfig } from 'astro/config';
import { listImages, toSmallWebp } from './src/lib/webp.js';

// While "npm run dev" is running, convert pictures the moment they are asked for.
// Without this, a new picture in src/images would not show until a restart.
/** @type {import('astro').AstroIntegration} */
const livePictures = {
	name: 'live-pictures',
	hooks: {
		'astro:server:setup': ({ server }) => {
			server.middlewares.use('/webp', async (req, res, next) => {
				try {
					const url = (req.url ?? '').split('?')[0];
					const file = decodeURIComponent(url).slice(1).replace(/\.webp$/, '');
					if (!listImages().includes(file)) return next();
					const webp = await toSmallWebp(file);
					res.setHeader('Content-Type', 'image/webp');
					res.setHeader('Cache-Control', 'no-cache');
					res.end(webp);
				} catch (error) {
					next(error);
				}
			});
		},
	},
};

// https://astro.build/config
export default defineConfig({
	integrations: [livePictures],
});
