import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = (path) =>
  readFileSync(new URL(`../dist/${path}index.html`, import.meta.url), 'utf8');

function config(hostname, dataset = {}) {
  const snippet = [
    ...html('').matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g),
  ].find(([, script]) => script.includes('posthog.init('))[1];
  const sandbox = {
    location: { hostname },
    document: {
      documentElement: { dataset },
      createElement: () => ({}),
      getElementsByTagName: () => [{ parentNode: { insertBefore() {} } }],
    },
  };
  sandbox.window = sandbox;
  runInNewContext(snippet, sandbox);
  return sandbox.posthog._i[0]?.[1];
}

test('prévia não inicia PostHog e a localização compartilhada não tem rastreamento', () => {
  expect(config('127.0.0.1')).toBeUndefined();
  expect(config('localhost')).toBeUndefined();
  expect(html('acompanhar/')).not.toContain('posthog.init(');
  expect(html('acompanhar/')).not.toContain('data-site-metrics=');
});

test('a medição mantém as campanhas e agrupa o mapa sem parâmetros privados', () => {
  const options = config('viajadoras.com');
  expect(options).toMatchObject({
    cookieless_mode: 'always',
    disable_session_recording: true,
    mask_all_text: true,
    mask_all_element_attributes: true,
    disable_capture_url_hashes: true,
    capture_pageleave: true,
  });
  const page = 'https://viajadoras.com/convite/';
  const properties = {
    $current_url: `${page}?grupo=interno&encontro=interno`,
    $session_entry_url: `${page}?grupo=interno`,
    $referrer: 'https://viajadoras.com/blog/#q=interno',
    utm_source: 'whatsapp',
    $heatmap_data: {
      [`${page}?grupo=interno`]: [{ x: 1 }],
      [`${page}#q=interno`]: [{ x: 2 }],
    },
  };
  const event = options.before_send({ event: '$$heatmap', properties });
  expect(JSON.stringify(event)).not.toContain('interno');
  expect(event.properties.$current_url).toBe(page);
  expect(event.properties.utm_source).toBe('whatsapp');
  expect(event.properties.$heatmap_data[page]).toEqual([{ x: 1 }, { x: 2 }]);
});

test('métricas da home levam a versão inclusive em saída e desempenho', () => {
  for (const homeVariant of ['controle', 'd']) {
    const options = config('viajadoras.com', {
      homeVariant,
      homeTest: 'home_mobile_v1',
    });
    for (const event of [
      '$pageview',
      '$pageleave',
      '$web_vitals',
      'home_ab_exposure',
      'home_ab_tap',
      'store_click',
    ]) {
      const sent = options.before_send({ event, properties: {} });
      expect(sent.properties).toMatchObject({
        home_variant: homeVariant,
        home_test: 'home_mobile_v1',
      });
    }
  }
  expect(
    config('viajadoras.com').before_send({
      event: 'store_click',
      properties: {},
    }).properties,
  ).toEqual({});
});

test('a prévia no domínio principal não inicializa o PostHog', () => {
  expect(
    config('viajadoras.com', { homePreview: 'true', homeVariant: 'd' }),
  ).toBeUndefined();
  expect(
    config('www.viajadoras.com', {
      homePreview: 'true',
      homeVariant: 'controle',
    }),
  ).toBeUndefined();
});
