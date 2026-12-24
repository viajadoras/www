import { afterEach, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import {
  deviceStoreUrl,
  inviteAppLink,
  recordStoreClick,
  storeCampaignUrl,
  storeClick,
} from '../src/scripts/product-links.ts';

const page = (path) => new URL(path, 'https://viajadoras.com');

const originalFetch = globalThis.fetch;
const originalWarn = console.warn;
afterEach(() => {
  globalThis.fetch = originalFetch;
  console.warn = originalWarn;
});

test('convite preserva somente comunidade e evento válidos', () => {
  expect(inviteAppLink('?grupo=abc-123&encontro=evt_1&email=private')).toBe(
    'viajadoras:///convite?grupo=abc-123&encontro=evt_1',
  );
  expect(inviteAppLink('?grupo=abc')).toBe('viajadoras:///convite?grupo=abc');
});

test('convite rejeita destino ausente, ambíguo, vazio ou malformado', () => {
  for (const query of [
    '',
    '?grupo=',
    '?grupo=abc&grupo=other',
    '?grupo=abc&encontro=',
    '?grupo=abc&encontro=x&encontro=y',
    '?grupo=../abc',
    `?grupo=${'x'.repeat(65)}`,
  ]) {
    expect(inviteAppLink(query)).toBeNull();
  }
});

test('mede apenas links para este aplicativo nas lojas oficiais', () => {
  expect(
    storeClick(
      'https://apps.apple.com/br/app/viajadoras/id6755790482',
      page('/ajuda/'),
    ),
  ).toEqual({ platform: 'ios', source: '/ajuda' });
  expect(
    storeClick(
      'https://play.google.com/store/apps/details?id=com.viajadoras.app',
      page('/'),
    ),
  ).toEqual({ platform: 'android', source: '/' });
  for (const href of [
    'not-a-url',
    'https://apps.apple.com.evil.example/id6755790482',
    'https://play.google.com/store/apps/details?id=com.other.app',
    'http://apps.apple.com/br/app/viajadoras/id6755790482',
  ]) {
    expect(storeClick(href, page('/'))).toBeNull();
  }
});

test('envia contrato first-party sem credenciais nem referrer', async () => {
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ ok: true }), { status: 202 });
  };
  await recordStoreClick({ platform: 'ios', source: '/convite' });
  expect(request.url).toBe(
    'https://api.viajadoras.com/api/v1/public/store-clicks',
  );
  expect(request.options).toMatchObject({
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
  });
  expect(JSON.parse(request.options.body)).toEqual({
    platform: 'ios',
    source: '/convite',
  });
});

test('preserva a origem pública no caminho até a home sem coletar parâmetros pessoais', () => {
  const href = 'https://apps.apple.com/br/app/viajadoras/id6755790482';
  expect(
    storeClick(
      href,
      page(
        '/?origem=%2Fblog%2Fcomo-fazer-amigas-em-uma-cidade-nova%2F&utm_source=instagram#baixar',
      ),
    ),
  ).toEqual({
    platform: 'ios',
    source: '/blog/como-fazer-amigas-em-uma-cidade-nova',
  });
  // Toda landing pública precisa estar na lista, senão o clique vira "/".
  const landings = readdirSync(new URL('../src/pages/', import.meta.url))
    .filter((f) => f.endsWith('.astro'))
    .map((f) => `/${f.replace('.astro', '')}`)
    .filter((p) => !['/index', '/404', '/convite', '/acompanhar'].includes(p));
  for (const path of landings) {
    expect(
      storeClick(href, page('/#baixar'), `https://viajadoras.com${path}/`)
        ?.source,
    ).toBe(path);
  }
  expect(storeClick(href, page('/blog/artigo/?origem=/ajuda'))).toEqual({
    platform: 'ios',
    source: '/blog/artigo',
  });
  expect(
    storeClick(href, page('/?origem=/sobre'), 'https://chatgpt.com/')?.source,
  ).toBe('/');
  expect(
    storeClick(href, page('/?origem=/sobre#baixar'), 'https://chatgpt.com/')
      ?.source,
  ).toBe('/');
  expect(
    storeClick(href, page('/#baixar'), 'https://viajadoras.com/users/abc')
      ?.source,
  ).toBe('/');
  for (const search of [
    '?origem=https://evil.example',
    '?origem=/blog/private?email=a',
    '?origem=/blog/../private',
    '?origem=/ajuda&origem=/blog',
    '?origem=/users/abc',
  ]) {
    expect(storeClick(href, page('/' + search + '#baixar'))).toEqual({
      platform: 'ios',
      source: '/',
    });
  }
});

test('falha de medição é explícita e não propaga para a navegação', async () => {
  const warnings = [];
  console.warn = (message) => warnings.push(message);
  globalThis.fetch = async () => {
    throw new TypeError('network unavailable');
  };
  await recordStoreClick({ platform: 'android', source: '/' });
  globalThis.fetch = async () => new Response(null, { status: 429 });
  await recordStoreClick({ platform: 'android', source: '/' });
  expect(warnings).toEqual([
    'Não foi possível medir o clique na loja.',
    'A medição do clique na loja não foi aceita.',
  ]);
});

test('baixar abre a loja do aparelho e mantém as opções no computador', () => {
  const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  expect(deviceStoreUrl(android)).toContain('play.google.com');
  expect(deviceStoreUrl(iphone)).toContain('apps.apple.com');
  expect(deviceStoreUrl(mac, 5)).toContain('apps.apple.com');
  expect(deviceStoreUrl(mac)).toBeNull();
});

test('links das lojas levam a campanha e continuam medidos', () => {
  const play =
    'https://play.google.com/store/apps/details?id=com.viajadoras.app&pcampaignid=web_share';
  for (const [path, variant, campaign] of [
    ['/', 'd', 'home_d'],
    ['/', 'controle', 'home_controle'],
    ['/blog/salvador-sozinha/', undefined, 'blog'],
    ['/companhia-para-viajar/', undefined, 'paginas'],
  ]) {
    const url = storeCampaignUrl(play, path, variant);
    expect(new URL(url).searchParams.get('referrer')).toBe(
      `utm_source=site&utm_medium=web&utm_campaign=${campaign}`,
    );
    expect(new URL(url).searchParams.has('pcampaignid')).toBe(false);
    expect(storeClick(url, page(path))?.platform).toBe('android');
    const apple = storeCampaignUrl(
      'https://apps.apple.com/br/app/viajadoras/id6755790482',
      path,
      variant,
    );
    expect(apple).toBe(
      `https://apps.apple.com/br/app/viajadoras/id6755790482?pt=128327531&ct=${campaign}&mt=8`,
    );
    expect(storeClick(apple, page(path))?.platform).toBe('ios');
  }
  expect(storeCampaignUrl('https://example.com/', '/')).toBeNull();
});
