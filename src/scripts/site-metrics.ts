import { recordStoreClick, storeClick } from './product-links';

type Properties = Record<string, string | number>;

declare global {
  interface Window {
    posthog?: { capture: (event: string, properties: Properties) => void };
  }
}

const production = ['viajadoras.com', 'www.viajadoras.com'].includes(
  location.hostname,
);
const preview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

function enabled() {
  return (
    (production || preview) &&
    !document.documentElement.dataset.homePreview &&
    document.body.hasAttribute('data-site-metrics')
  );
}

function capture(event: string, properties: Properties) {
  if (!enabled()) return;
  const { homeTest, homeVariant } = document.documentElement.dataset;
  const data = {
    pagina: location.pathname,
    ...(homeTest && homeVariant
      ? { home_test: homeTest, home_variant: homeVariant }
      : {}),
    ...properties,
  };
  if (production) window.posthog?.capture?.(event, data);
  else console.info('[Medição local]', event, data);
}

export function siteAction(acao: string, local: string) {
  capture('site_action', { acao, local });
}

function position(link: HTMLAnchorElement) {
  if (link.closest('header')) return 'cabecalho';
  if (link.closest('footer')) return 'rodape';
  const top = link.getBoundingClientRect().top + window.scrollY;
  if (top < window.innerHeight) return 'topo';
  return top < document.documentElement.scrollHeight * 0.66 ? 'meio' : 'fim';
}

// A página inicial não tem campos de entrada. Guardamos somente a célula
// tocada, sem texto, seletores, destino do link ou identificador próprio.
function trackHome() {
  if (!document.documentElement.dataset.homeTest || location.pathname !== '/')
    return;
  const cell = (v: number) => Math.round(v / 16) * 16;
  let remaining = 30;
  document.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest('input, textarea, select, [contenteditable]'))
        return;
      if (event.isTrusted && event.detail > 0 && remaining > 0) {
        remaining--;
        capture('home_ab_tap', {
          x16: cell(event.pageX),
          y16: cell(event.pageY),
          w16: cell(innerWidth),
        });
      }
      const summary = event.target.closest('details:not([open]) > summary');
      if (summary?.closest('#faq')) siteAction('faq_aberta', 'faq');
      if (summary?.closest('#cidades')) siteAction('cidades_abertas', 'rodape');
      if (summary?.closest('header')) siteAction('menu_aberto', 'cabecalho');
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      if (link?.pathname === '/ajuda/' && !link.dataset.action)
        siteAction('ajuda', position(link));
    },
    { capture: true },
  );
}

export function trackDownloads() {
  if (!enabled()) return;
  trackHome();
  const entryPage = new URL(location.href);
  const seen = new Set<string>();
  const visible = new Set<HTMLAnchorElement>();

  // Um par de selos das lojas conta como uma única exposição do bloco.
  function impression(link: HTMLAnchorElement) {
    const cta = link.closest<HTMLElement>('[data-cta]')?.dataset.cta ?? 'outro';
    const properties = { cta, posicao: position(link) };
    if (!seen.has(cta)) {
      seen.add(cta);
      capture('download_cta_view', properties);
    }
    return properties;
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const link = entry.target as HTMLAnchorElement;
          if (entry.intersectionRatio < 0.5) {
            visible.delete(link);
            continue;
          }
          visible.add(link);
        }
        flushVisible();
      },
      { threshold: 0.5 },
    );

    function flushVisible() {
      if (document.visibilityState !== 'visible') return;
      for (const link of visible) {
        impression(link);
        observer.unobserve(link);
      }
      visible.clear();
    }

    document.addEventListener('visibilitychange', flushVisible);
    for (const link of document.querySelectorAll<HTMLAnchorElement>(
      'a[href]',
    )) {
      if (
        link.hasAttribute('data-download') ||
        storeClick(link.href, entryPage)
      ) {
        observer.observe(link);
      }
    }
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link) return;
    if (link.dataset.action) {
      siteAction(
        link.dataset.action,
        link.closest('footer')
          ? 'rodape'
          : link.closest('section[id]')?.id || 'conteudo',
      );
    }

    const click = storeClick(link.href, entryPage, document.referrer);
    if (!click) {
      if (link.hasAttribute('data-download') && link.hash === '#baixar') {
        capture('download_options_click', impression(link));
      }
      return;
    }
    if (production) {
      void recordStoreClick(click).then((falha) => {
        if (falha)
          capture('store_click_error', { motivo: falha, loja: click.platform });
      });
    }
    capture('store_click', {
      ...impression(link),
      store: click.platform === 'ios' ? 'app' : 'play',
      origem: click.source,
    });
  });
}
