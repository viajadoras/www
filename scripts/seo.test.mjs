import { expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const html = (path) => readFile(new URL(path, dist), 'utf8');

const newPosts = [
  'amigas-para-sair-goiania',
  'como-achar-companhia-para-viajar-mulher',
  'como-sair-sozinha-e-fazer-amigas',
  'grupo-de-viagem-para-mulheres-como-montar',
  'viagens-para-mulheres-brasil-ideias-de-roteiro',
  'roteiro-de-fim-de-semana-sozinha-brasil',
  'como-pedir-ajuda-viajando-sozinha',
  'mala-e-documentos-viagem-mulher-checklist',
  'o-que-fazer-em-goiania-sozinha',
  'chapada-dos-veadeiros-sozinha-ou-em-grupo',
  'pesquisa-mulheres-deixam-de-viajar-sozinhas-seguranca',
  'roles-em-goiania-para-fazer-amigas',
];
const posts1019 = [
  'lugares-para-ir-sozinha',
  'grupos-de-viagem-para-quem-vai-sozinha',
  'destinos-para-primeira-viagem-sozinha-brasil',
];
const posts1117 = [
  'viajar-sozinha-no-reveillon-e-verao',
  'pirenopolis-e-bate-voltas-perto-de-goiania',
  'rio-de-janeiro-sozinha-mulher',
];

test('sitemap preserva só páginas públicas, com canonical único e metadados', async () => {
  const sitemap = await html('sitemap-0.xml');
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(urls.length).toBe(40);
  expect(urls).toContain('https://viajadoras.com/parcerias/');
  expect(new Set(urls).size).toBe(urls.length);
  expect(urls.some((u) => /convite|404|obrigada/.test(u))).toBe(false);
  for (const url of urls) {
    const page = await html(`${new URL(url).pathname.slice(1)}index.html`);
    expect(page.match(/<h1\b/g)?.length).toBe(1);
    expect(page).toContain(`rel="canonical" href="${url}"`);
    expect(page).toContain('name="description"');
    expect(page).not.toContain('href="/?origem=');
    expect(page).not.toContain('noindex');
    // Termos que atraem busca por acompanhante (Search Console, out/2026).
    expect(page).not.toMatch(
      /companhia feminina|conhecer mulheres|mulheres (de|para) companhia/i,
    );
  }
  const blogLastmod = [
    ...sitemap.matchAll(/<loc>[^<]+\/blog\/([^<]+)\/<\/loc><lastmod>([\d-]+)/g),
  ];
  expect(blogLastmod.length).toBe(27);
  for (const [, slug, lastmod] of blogLastmod) {
    const post = await readFile(
      new URL(`../src/pages/blog/${slug}.md`, import.meta.url),
      'utf8',
    );
    const updated = post.match(/^updated: '([\d-]+)'/m)?.[1];
    expect(lastmod).toBe(updated ?? post.match(/^date: '([\d-]+)'/m)[1]);
  }
});

test('404 e convite ficam fora do índice, sem alterar vínculos do app', async () => {
  expect(await html('404.html')).toContain('noindex');
  expect(await html('convite/index.html')).toContain('noindex');
  expect(await html('_redirects')).toContain('/obrigada/ / 301');
  // URLs antigas que já tinham impressões no Google.
  for (const line of [
    '/companhia-feminina-para-sair/ /companhia-para-sair-goiania/ 301',
    '/blog/companhia-feminina-para-sair-goiania/ /blog/amigas-para-sair-goiania/ 301',
    '/blog/como-sair-sozinha-e-conhecer-mulheres/ /blog/como-sair-sozinha-e-fazer-amigas/ 301',
  ]) {
    expect(await html('_redirects')).toContain(line);
  }
  expect(await html('.well-known/assetlinks.json')).toContain(
    'com.viajadoras.app',
  );
  expect(await html('.well-known/apple-app-site-association')).toContain(
    'appID',
  );
});

test('cada artigo tem capa própria, breadcrumb e acesso direto às duas lojas', async () => {
  const folders = (
    await readdir(new URL('blog/', dist), { withFileTypes: true })
  ).filter((d) => d.isDirectory());
  const images = new Set();
  for (const folder of folders) {
    const page = await html(`blog/${folder.name}/index.html`);
    const schemas = [
      ...page.matchAll(
        /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
      ),
    ].map((m) => JSON.parse(m[1]));
    const article = schemas.find((s) => s['@type'] === 'BlogPosting');
    expect(article.datePublished).toBe(
      folder.name === 'como-se-locomover-em-goiania-sem-carro' ? '2026-12-09' : posts1117.includes(folder.name)
        ? '2026-11-17'
        : folder.name === 'como-conhecer-viajantes-no-destino'
          ? '2026-11-16'
          : posts1019.includes(folder.name)
            ? '2026-10-19'
            : newPosts.includes(folder.name)
              ? '2026-10-09'
              : [
                    'primeira-viagem-sozinha-mulher',
                    'viagem-a-trabalho-sozinha-dicas',
                  ].includes(folder.name)
                ? '2026-10-04'
                : [
                      'como-dividir-gastos-viagem-entre-amigas',
                      'combinar-passeios-amigas-rotinas-diferentes',
                    ].includes(folder.name)
                  ? '2026-09-07'
                  : '2026-09-06',
    );
    expect(article.dateModified >= article.datePublished).toBe(true);
    expect(article.image.length).toBe(1);
    images.add(article.image[0]);
    expect(schemas.some((s) => s['@type'] === 'BreadcrumbList')).toBe(true);
    expect(page).toContain('id="baixar"');
    expect(page).toContain('href="#baixar"');
    expect(page).toContain('apps.apple.com/br/app/viajadoras/id6755790482');
    expect(page).toContain(
      'play.google.com/store/apps/details?id=com.viajadoras.app',
    );
    expect(page).toContain(`property="og:image" content="${article.image[0]}"`);
  }
  expect(images.size).toBe(folders.length);
});

test('site identifica a empresa oficial sem expor endereço residencial', async () => {
  const about = await html('sobre/index.html');
  const schemas = [
    ...about.matchAll(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
    ),
  ].map((m) => JSON.parse(m[1]));
  const organization = schemas.find((s) => s['@type'] === 'Organization');
  expect(organization.legalName).toBe('VIAJADORAS INOVA SIMPLES (I.S.)');
  expect(organization.taxID).toBe('67102571000108');
  expect(organization.address.streetAddress).toBeUndefined();
  expect(schemas.some((s) => s['@type'] === 'AboutPage')).toBe(true);
  for (const path of [
    'index.html',
    'sobre/index.html',
    'privacidade/index.html',
    'termos/index.html',
  ]) {
    const page = await html(path);
    expect(page).toContain('67.102.571/0001-08');
    expect(page).toContain('https://www.finep.gov.br/');
    expect(page).toContain('/images/apoio/finep.png');
    expect(page).not.toMatch(
      /GT TECNOLOGIA|46\.112\.388|Pedro Paulo|74663|74\.663/,
    );
  }
});

test('home comunica rolês, viagem e confiança com FAQ estruturado', async () => {
  const home = await html('index.html');
  expect(home).toMatch(/<h1[^>]*>Faça amigas para viajar pelo Brasil e sair na sua cidade<\/h1>/);
  expect(home).toContain('App gratuito só para mulheres');
  for (const id of ['como-funciona', 'roles', 'confianca', 'faq', 'baixar']) {
    expect(home).toContain(`id="${id}"`);
  }
  expect(home).toContain('Selfie verificada pela equipe');
  expect(home).toContain('"@type":"FAQPage"');
});

test('rolês e guia de Goiânia levam às lojas sem passar por inscrição vencida', async () => {
  const home = await html('index.html');
  expect(home).not.toContain('inscricao-brunch');
  expect(home).toContain('href="/blog/como-sair-sozinha-e-fazer-amigas/"');
  expect(home).not.toMatch(/rolês em Goiânia|18 anos|18\+|\+18/i);
  expect(await html('ajuda/index.html')).toContain('pelo menos 18 anos');
  const blog = await html('blog/index.html');
  expect(blog).toContain('href="/companhia-para-sair-goiania/"');
  const guide = await html('companhia-para-sair-goiania/index.html');
  for (const [page, cta] of [[home, 'home_roles'], [guide, 'goiania_inicio']]) {
    expect(page).toContain(`href="#baixar" data-download data-cta="${cta}"`);
    const stores = page.split('id="baixar"')[1];
    expect(stores).toContain('apps.apple.com/br/app/viajadoras/id6755790482');
    expect(stores).toContain('play.google.com/store/apps/details?id=com.viajadoras.app');
  }
});
