// Execute com node scripts/generate-brand-assets.mjs ao atualizar os dois SVGs da marca.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const asset = (path) => new URL(`../public/${path}`, import.meta.url);
const symbol = await readFile(asset('images/simbolo.svg'), 'utf8');
const horizontal = await readFile(asset('images/viajadoras.svg'), 'utf8');
const paths = symbol.slice(symbol.indexOf('<path'), symbol.indexOf('</svg>'));

// O ícone do navegador tem fundo branco fixo em ambas as aparências.
// Nos ícones de instalação, a marca inteira cabe no círculo central de 80%.
function square(side, corner) {
  const x = 244 - side / 2;
  const y = 321.5 - side / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="${x} ${y} ${side} ${side}" role="img" aria-label="Viajadoras">
<rect x="${x}" y="${y}" width="${side}" height="${side}" rx="${corner}" fill="#fff"/>
${paths}</svg>\n`;
}

const raster = (svg, width, height) =>
  sharp(Buffer.from(svg), { density: 288 }).resize(width, height, {
    fit: 'contain',
    background: 'transparent',
  });

await writeFile(asset('logo.svg'), square(620, 131));
await raster(square(620, 0), 48).png().toFile(asset('favicon.png').pathname);
await raster(square(700, 0), 180)
  .removeAlpha()
  .png()
  .toFile(asset('images/apple-touch-icon.png').pathname);

for (const width of [96, 128, 192, 512]) {
  const image = raster(square(744, 0), width).removeAlpha();
  if (width !== 96) {
    const name = width === 512 ? 'logo.png' : `images/logo-${width}.png`;
    await image.clone().png().toFile(asset(name).pathname);
  }
  if (width !== 512) {
    await image
      .webp({ lossless: true })
      .toFile(asset(`images/logo-${width}.webp`).pathname);
  }
}

// Preserva os endereços públicos antigos e suas dimensões originais.
await raster(symbol, 392, 546)
  .webp({ lossless: true })
  .toFile(asset('images/logo-fundo-claro.webp').pathname);
const reversed = raster(horizontal.replaceAll('#000000', '#FFFFFF'), 879, 336);
await reversed.clone().png().toFile(asset('logo_com_texto.png').pathname);
await reversed
  .webp({ lossless: true })
  .toFile(asset('logo_com_texto.webp').pathname);
