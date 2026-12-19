import { readFileSync } from 'node:fs';
import sharp from 'sharp';
const svg = readFileSync('public/icon.svg', 'utf8');
const square = svg.replace(' rx="112"', ''); // iPadOS arrondit lui-même
const png = (src: string, size: number, out: string): Promise<unknown> => sharp(Buffer.from(src), { density: 300 }).resize(size, size).png({ compressionLevel: 9 }).toFile(`public/${out}`);
await Promise.all([png(square, 180, 'apple-touch-icon.png'), png(svg, 192, 'icon-192.png'), png(svg, 512, 'icon-512.png'), png(square, 512, 'icon-maskable-512.png')]);
