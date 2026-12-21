import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const page = readFileSync(
  new URL('../dist/index.html', import.meta.url),
  'utf8',
);
const scripts = [...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(
  (m) => m[1],
);
const assign = scripts.find((s) => s.includes('crypto.getRandomValues'));
const d = page.match(/<template id="home-d">([\s\S]*?)<\/template>/)?.[1];

function openHome({
  ua = 'Android Mobile',
  hostname = 'viajadoras.com',
  query = '',
  byte = 1,
  saved = new Map(),
  blocked = false,
} = {}) {
  const dataset = {};
  const env = {
    window: { addEventListener() {} },
    location: { hostname, search: query },
    document: { documentElement: { dataset } },
    navigator: { userAgent: ua },
    URLSearchParams,
    sessionStorage: {
      getItem(k) {
        if (blocked) throw new Error('blocked');
        return saved.get(k);
      },
      setItem(k, v) {
        saved.set(k, v);
      },
    },
    crypto: {
      getRandomValues(buffer) {
        buffer[0] = byte;
        return buffer;
      },
    },
  };
  runInNewContext(assign, env);
  return dataset;
}

test('cada versão tem uma abertura e destinos válidos', () => {
  expect(d).toBeDefined();
  expect(d.match(/<h1\b/g)?.length).toBe(1);
  expect(d).toContain('Amigas pra sair.');
  expect(d).toContain('18 anos');
  for (const id of [
    'conteudo',
    'confianca',
    'roles',
    'como-funciona',
    'faq',
    'baixar',
    'cidades',
  ])
    expect(d).toContain('id="' + id + '"');
  expect(d).toContain('data-download data-cta="home_abertura"');
  expect(d).toContain('com.viajadoras.app');
  expect(d).toContain('id6755790482');
  expect(d).not.toContain('127.0.0.1');
  expect(new Set([...d.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])).size).toBe(
    [...d.matchAll(/ id="([^"]+)"/g)].length,
  );
});

test('a prévia D tem navegação para telas largas e QR para o celular', () => {
  const nav = d.match(/<nav class="wide-nav"[^>]*>(.*?)<\/nav>/s)?.[1];
  for (const href of [
    '#como-funciona',
    '#roles',
    '/blog/',
    '/ajuda/',
    '#baixar',
  ])
    expect(nav).toContain(`href="${href}"`);
  const abertura = d.split('id="para-quem"')[1].split('</section>')[0];
  expect(abertura).toContain('/images/baixar-qr.svg');
  expect(abertura).toContain('com.viajadoras.app');
  expect(abertura).toContain('id6755790482');
});

test('sorteio divide igualmente os 256 resultados e persiste só a versão na aba', () => {
  let n = 0;
  for (let byte = 0; byte < 256; byte++) {
    const saved = new Map();
    const first = openHome({ byte, saved });
    expect(first.homeTest).toBe('home_mobile_v1');
    expect(['controle', 'd']).toContain(first.homeVariant);
    if (first.homeVariant === 'd') n++;
    expect([...saved]).toEqual([['home_mobile_v1', first.homeVariant]]);
    expect(openHome({ saved, byte: 255 - byte })).toEqual(first);
  }
  expect(n).toBe(128);
});
test('desktops, tablets e armazenamento indisponível ficam fora da amostra', () => {
  for (const ua of ['Macintosh', 'Android 14; Tablet', 'iPad', 'Windows NT'])
    expect(openHome({ ua })).toEqual({});
  expect(openHome({ blocked: true })).toEqual({});
  expect(openHome({ ua: 'iPhone' }).homeVariant).toBe('controle');
});
test('o parâmetro de prévia não interfere no sorteio público', () => {
  for (const hostname of ['viajadoras.com', 'www.viajadoras.com']) {
    expect(openHome({ hostname, query: '?home=d' }).homeVariant).toBe(
      'controle',
    );
    expect(
      openHome({ hostname, query: '?home=off', byte: 180 }).homeVariant,
    ).toBe('d');
  }
  expect(
    openHome({ hostname: '127.0.0.1', query: '?home=d' }).homeVariant,
  ).toBe('d');
});

test('links de prévia funcionam em produção sem ler ou alterar a versão da aba', () => {
  const saved = new Map([['home_mobile_v1', 'controle']]);
  for (const hostname of ['viajadoras.com', 'www.viajadoras.com']) {
    for (const homeVariant of ['controle', 'd']) {
      const result = openHome({
        hostname,
        query: '?previa=' + homeVariant,
        blocked: true,
        saved,
        ua: 'Macintosh',
      });
      expect(result.homePreview).toBe('true');
      expect(result.homeVariant).toBe(homeVariant);
      expect(result.homeTest).toBeUndefined();
      expect(openHome({ hostname, saved }).homeVariant).toBe('controle');
    }
    expect(openHome({ hostname, query: '?previa=off', saved }).homeTest).toBe(
      'home_mobile_v1',
    );
  }
});
