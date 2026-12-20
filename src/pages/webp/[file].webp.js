// Makes one small WebP file for every picture in src/images.
// Example: src/images/robot.png becomes /webp/robot.png.webp
import { listImages, toSmallWebp } from '../../lib/webp.js';

export function getStaticPaths() {
	return listImages().map((file) => ({ params: { file } }));
}

export async function GET({ params }) {
	return new Response(await toSmallWebp(params.file), {
		headers: { 'Content-Type': 'image/webp' },
	});
}
