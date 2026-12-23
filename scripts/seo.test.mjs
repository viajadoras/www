import { expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
// O conteúdo de <template> não faz parte da página exibida pelo controle.
const html = async (path) => (await readFile(new URL(path, dist), 'utf8'))
  .replace(/<template id="home-d">[\s\S]*?<\/template>/, '');

const dezembro = [
  'comer-sozinha-em-restaurante',
  'como-ir-a-praia-sozinha',
  'como-montar-clube-do-livro',
  'grupo-de-corrida-para-iniciantes',
  'ir-ao-cinema-sozinha',
  'o-que-fazer-com-as-amigas-gastando-pouco',
  'o-que-fazer-no-aniversario-sozinha',
  'quanto-custa-viajar-sozinha',
];
const dezembro23 = [
  'hobbies-femininos',
  'nao-tenho-amigas',
  'onde-viajar-sozinha-em-janeiro',
];
const novosGuias = [
  'como-fazer-amigas-depois-dos-40-50-e-60',
  'vida-social-depois-da-separacao',
  'como-fazer-amigas-sendo-mae',
  'fazer-amigas',
  'fazer-amigas-sao-paulo',
  'fazer-amigas-rio-de-janeiro',
  'fazer-amigas-brasilia',
  'fazer-amigas-belo-horizonte',
  'fazer-amigas-curitiba',
  'fazer-amigas-salvador',
  'fazer-amigas-recife',
];
const brasil = [
  'como-fazer-amigas-depois-dos-30',
  'companhia-para-shows-e-festivais',
  'carnaval-2027-sozinha',
  'salvador-sozinha',
  'passeios-sozinha-capitais',
];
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
  expect(urls.length).toBe(42 + dezembro.length + dezembro23.length + brasil.length + novosGuias.length);
  expect(urls).toContain(
    'https://viajadoras.com/blog/aplicativo-para-fazer-amigas/',
  );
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
  expect(blogLastmod.length).toBe(29 + dezembro.length + dezembro23.length + brasil.length + novosGuias.length);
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
      dezembro23.includes(folder.name) ? '2026-12-23' : dezembro.includes(folder.name) ? '2026-12-22' : novosGuias.includes(folder.name) ||
        folder.name === 'hobbies-para-fazer-amigas'
        ? '2026-12-17'
        : folder.name === 'aplicativo-para-fazer-amigas'
          ? '2026-12-16'
          : brasil.includes(folder.name)
            ? '2026-12-13'
            : folder.name === 'como-se-locomover-em-goiania-sem-carro'
              ? '2026-12-09'
              : posts1117.includes(folder.name)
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

test('hobbies têm convites, sugestões e caminhos de descoberta', async () => {
  const route = '/blog/hobbies-para-fazer-amigas/';
  for (const path of [
    'index.html',
    'blog/index.html',
    'blog/aplicativo-para-fazer-amigas/index.html',
    'sitemap-0.xml',
    'rss.xml',
    'llms.txt',
  ]) {
    expect(await html(path)).toContain(route);
  }
  const home = await html('index.html');
  expect(home).toContain(`href="${route}" data-action="guia_hobbies"`);
  expect(
    home.match(/Como encontro companhia para praticar meus hobbies\?/g)?.length,
  ).toBe(2);
  const guide = await html(route.slice(1) + 'index.html');
  expect(guide.match(/<blockquote\b/g)?.length).toBe(8);
  expect(guide).toContain('list="atividades"');
  expect(
    guide
      .split('<datalist id="atividades">')[1]
      .split('</datalist>')[0]
      .match(/<option\b/g)?.length,
  ).toBe(8);
  expect(guide).toContain('Puxar assunto');
  expect(guide).toContain('Praticar hobbies');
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
  expect(home).toMatch(
    /<h1[^>]*>Faça amigas para viajar pelo Brasil e sair na sua cidade<\/h1>/,
  );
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
  for (const [page, cta] of [
    [home, 'home_roles'],
    [guide, 'goiania_inicio'],
  ]) {
    expect(page).toContain(`href="#baixar" data-download data-cta="${cta}"`);
    const stores = page.split('id="baixar"')[1];
    expect(stores).toContain('apps.apple.com/br/app/viajadoras/id6755790482');
    expect(stores).toContain(
      'play.google.com/store/apps/details?id=com.viajadoras.app',
    );
  }
});

test('bio, QR e parcerias nacionais têm caminhos distintos', async () => {
  for (const slug of brasil)
    expect(await html('blog/index.html')).toContain('/blog/' + slug + '/');
  const redirects = await html('_redirects');
  for (const path of ['/baixar', '/baixar/']) {
    expect(redirects.split('\n')).toContain(
      path +
        ' /?utm_source=instagram&utm_medium=social&utm_campaign=bio_app 302',
    );
  }
  expect(await html('parcerias/index.html')).toContain('Parcerias pelo Brasil');
  expect(await html('index.html')).toContain('baixar-qr.svg');
  expect(await html('images/baixar-qr.svg')).toContain('<svg');
});

test('convites nacionais e lista de mala têm acesso direto', async () => {
  const route = '/blog/aplicativo-para-fazer-amigas/';
  for (const item of [
    'index',
    'viagens-para-mulheres/index',
    'companhia-para-viajar/index',
    'blog/index',
  ]) {
    expect(await html(item + '.html')).toContain(`href="${route}"`);
  }
  const guide = await html(route.slice(1) + 'index.html');
  expect(guide).toContain('data-blog-tool="invite"');
  expect(guide).toContain('Comunidades na região');
  expect(guide).toContain('Foto de Cristina Dourado');
  const packing = await html(
    'blog/mala-e-documentos-viagem-mulher-checklist/index.html',
  );
  expect(packing).toContain('href="#mala"');
  expect(packing).toContain('id="mala"');
  expect(packing).toContain('value="7"');
  for (const slug of [
    'carnaval-2027-sozinha',
    'como-fazer-amigas-depois-dos-30',
    'passeios-sozinha-capitais',
  ]) {
    expect(await html('blog/' + slug + '/index.html')).toContain(
      'property="og:image:type" content="image/webp"',
    );
  }
});

test('a página inicial liga cada interesse ao guia e descreve o fluxo atual do app', async () => {
  const home = await html('index.html');
  const trip = await html('companhia-para-viajar/index.html');
  const help = await html('ajuda/index.html');
  for (const page of [home, trip, help]) {
    expect(page).toContain('Viagens');
    expect(page).toContain('mesmo estado ou país');
    expect(page).not.toContain('Planos de viagem');
  }
  expect(help).toContain('Registrar viagem');
  expect(trip).toContain('Aba Viagens');
  for (const [action, path] of [
    ['datas', '/companhia-para-viajar/'],
    ['show', '/blog/companhia-para-shows-e-festivais/'],
    ['amigas', '/blog/como-fazer-amigas-depois-dos-30/'],
    ['salvador', '/blog/salvador-sozinha/'],
  ]) {
    expect(home).toContain(`href="${path}" data-action="guia_${action}"`);
    expect(await html(path.slice(1) + 'index.html')).not.toContain('noindex');
  }
  const show = await html('blog/companhia-para-shows-e-festivais/index.html');
  expect(show.indexOf('class="blog-tool"')).toBeGreaterThan(
    show.indexOf('id="texto"'),
  );
  expect(show.match(/id="ferramenta"/g)?.length).toBe(1);
});

test('convites são específicos por cidade e mantêm links, fontes e atribuição', async () => {
  const entrada = await html('blog/fazer-amigas/index.html');
  const home = await html('index.html');
  const locais = new Set();
  const fontes = new Set();
  for (const slug of novosGuias) {
    const url = '/blog/' + slug + '/';
    expect(await html('llms.txt')).toContain(url);
    expect(await html('rss.xml')).toContain(url);
    expect(entrada).toContain(url);
    if (!slug.startsWith('fazer-amigas-')) continue;
    expect(home).toContain('href="' + url + '"');
    const page = await html(url.slice(1) + 'index.html');
    expect(page.match(/<button[^>]*data-copy-plan/g)?.length).toBe(2);
    expect(page.match(/data-cta="cidade_apos_copia"/g)?.length).toBe(2);
    const mensagem = new URL(
      page.match(/href="(https:\/\/wa\.me\/\?text=[^"]+)"/)[1],
    ).searchParams.get('text');
    for (const pos of ['1. ', '2. ']) {
      const lugar = mensagem
        .split('\n')
        .find((l) => l.startsWith(pos))
        .slice(3);
      expect(page).toContain(lugar);
      locais.add(lugar);
    }
    for (const m of page.matchAll(
      /href="(https:[^"]+)" data-action="fonte_local"/g,
    ))
      fontes.add(m[1]);
  }
  expect(locais.size).toBe(14);
  expect(fontes.size).toBe(14);
});

test('capas dos artigos e miniaturas oferecem imagens para telas pequenas', async () => {
  const blog = await html('blog/index.html');
  const miniaturas = [...blog.matchAll(/<article data-blog-card[^>]*>[\s\S]*?<img [^>]*>/g)];
  expect(miniaturas.length).toBeGreaterThan(0);
  for (const [card] of miniaturas) {
    expect(card).toMatch(/srcset="[^"]+ 160w, [^"]+ 320w"/);
  }
  for (const folder of await readdir(new URL('blog/', dist), { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    const article = await html(`blog/${folder.name}/index.html`);
    const cover = article.match(/<img [^>]*class="story-cover"[^>]*>/)?.[0];
    if (cover) {
      expect(cover).toContain('fetchpriority="high"');
      expect(cover).toMatch(/srcset="[^"]+ 400w, [^"]+ 680w/);
    }
  }
});

test('guias ilustrados têm acesso pelo blog, capa publicada e entrada no RSS', async () => {
  const blog = await html('blog/index.html');
  const feed = await html('rss.xml');
  for (const slug of [...dezembro, ...dezembro23]) {
    const route = '/blog/' + slug + '/';
    const page = await html(route.slice(1) + 'index.html');
    expect(blog).toContain('href="' + route + '"');
    expect(feed).toContain('https://viajadoras.com' + route);
    expect(page).toContain('Capa ilustrativa gerada por IA');
    const image = page.match(/src="(\/images\/blog\/[^"]+-ilustracao.webp)"/);
    expect(image).toBeTruthy();
    expect((await readFile(new URL(image[1].slice(1), dist))).length).toBeGreaterThan(0);
  }
});
