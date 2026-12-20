// Turns any picture in src/images into a WebP that is under 200 KB.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

export const MAX_BYTES = 200_000; // 200 KB
const MAX_WIDTH = 1600; // wide enough for any spot on the site
const IMAGE_DIR = path.join(process.cwd(), 'src', 'images');

const finished = new Map(); // remembers pictures that are already converted

export function listImages() {
	if (!fs.existsSync(IMAGE_DIR)) return [];
	return fs
		.readdirSync(IMAGE_DIR, { withFileTypes: true })
		.filter((item) => item.isFile() && !item.name.startsWith('.'))
		.map((item) => item.name);
}

export async function toSmallWebp(fileName) {
	const filePath = path.join(IMAGE_DIR, fileName);
	const { mtimeMs, size } = fs.statSync(filePath);
	const key = `${fileName}|${mtimeMs}|${size}`;
	if (!finished.has(key)) finished.set(key, await convert(filePath, fileName));
	return finished.get(key);
}

async function convert(filePath, fileName) {
	const input = fs.readFileSync(filePath);
	try {
		const options = { animated: true }; // keeps moving GIFs moving
		const info = await sharp(input, options).metadata();

		// Drawings (SVG) have no fixed size, so draw them big to keep them sharp.
		if (info.format === 'svg') {
			options.density = Math.min(2400, Math.max(72, (72 * MAX_WIDTH) / info.width));
		}

		// Lower the quality a bit at a time. If that is not enough, shrink and retry.
		for (let width = MAX_WIDTH; width >= 100; width = Math.round(width * 0.75)) {
			for (const quality of [82, 70, 58, 45]) {
				const webp = await sharp(input, options)
					.rotate() // keeps phone photos the right way up
					.resize({ width, withoutEnlargement: true })
					.webp({ quality })
					.toBuffer();
				if (webp.length < MAX_BYTES) return webp;
			}
		}
	} catch (error) {
		throw new Error(
			`Could not convert "${fileName}". If it is an iPhone HEIC photo, save it as a JPG first. (${error.message})`,
		);
	}
	throw new Error(`Could not get "${fileName}" under 200 KB. Try a shorter or smaller picture.`);
}
