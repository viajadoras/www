import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const dist = new URL('../dist/', import.meta.url);
const read = (file) => readFile(new URL(file, dist), 'utf8');
const image = (url) =>
  sharp(
    new URL(new URL(url, 'https://viajadoras.com').pathname.slice(1), dist)
      .pathname,
  );

test('assinatura, símbolo e favicon usam os mesmos contornos em fundo claro', async () => {
  for (const file of [
    'images/viajadoras.svg',
    'images/simbolo.svg',
    'logo.svg',
  ]) {
    const svg = await read(file);
    for (const id of ['base', 'contorno']) {
      expect(svg).toContain(`id="${id}" fill="#000000"`);
    }
    expect(svg).toContain('fill="#5938EB"');
    expect(svg).toContain('fill="#F9873E"');
  }
});

test('os ícones de instalação cabem na máscara circular sem perder a base', async () => {
  const manifest = JSON.parse(await read('manifest.json'));
  for (const icon of manifest.icons) {
    const { data, info } = await image(icon.src)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const size = info.width;
    expect(icon.sizes).toBe(`${size}x${info.height}`);
    if (!icon.purpose.includes('maskable')) continue;
    let radius = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (data[3 * (y * size + x)] < 245) {
          radius = Math.max(
            radius,
            Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2),
          );
        }
      }
    }
    expect(radius).toBeGreaterThan(0);
    expect(radius).toBeLessThan(size * 0.4);
  }
});

test('o tamanho publicado da marca coincide com a imagem da organização e do blog', async () => {
  for (const file of [
    'index.html',
    'blog/primeira-viagem-sozinha-mulher/index.html',
  ]) {
    const html = await read(file);
    const schemas = [
      ...html.matchAll(
        /<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs,
      ),
    ].map((m) => JSON.parse(m[1]));
    const logo =
      schemas.find((s) => s.logo)?.logo ??
      schemas.find((s) => s.publisher?.logo)?.publisher.logo;
    const { width, height } = await image(logo.url).metadata();
    expect(logo.width).toBe(width);
    expect(logo.height).toBe(height);
  }
});
