import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const html = (path) => readFile(new URL(path, dist), 'utf8');
const preview = (page) => page.match(/<meta property="og:image" content="([^"]+)"/)?.[1];

test('link do site usa a foto oficial em Open Graph e no X, mantendo as capas dos artigos', async () => {
  const home = await html('index.html');
  const image = preview(home);
  expect(image).toMatch(/^https:\/\/viajadoras\.com\/_astro\/grupo\.[\w-]+\.jpg$/);
  const jpeg = await readFile(new URL(new URL(image).pathname.slice(1), dist));
  expect(jpeg.subarray(0, 2).toString('hex')).toBe('ffd8');
  expect(jpeg.length).toBeLessThan(300_000);
  for (const page of [home, await html('sobre/index.html'), await html('parcerias/index.html')]) {
    expect(preview(page)).toBe(image);
    expect(page).toContain(`property="og:image:secure_url" content="${image}"`);
    expect(page).toContain(`name="twitter:image" content="${image}"`);
    expect(page).toContain('property="og:image:width" content="1200"');
    expect(page).toContain('property="og:image:height" content="630"');
    expect(page).toContain('Foto de Cristina Dourado</');
  }
  expect(home).toContain('1º encontro das Viajadoras');
  expect(home).toContain('Casa Pomar');
  expect(home).toContain('/_astro/roda.');
  expect(preview(await html('blog/como-sair-sozinha-e-fazer-amigas/index.html'))).toContain('/images/blog/');
});
