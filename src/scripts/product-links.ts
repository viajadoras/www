import { appStoreUrl, playStoreUrl } from '../data/site';

export function inviteAppLink(search: string): string | null {
  const query = new URLSearchParams(search);
  const group = query.get('grupo');
  const event = query.get('encontro');
  const identifier = /^[a-zA-Z0-9_-]{1,64}$/;
  if (
    !group ||
    !identifier.test(group) ||
    query.getAll('grupo').length !== 1 ||
    query.getAll('encontro').length > 1 ||
    (event !== null && !identifier.test(event))
  ) {
    return null;
  }
  const params = new URLSearchParams({ grupo: group });
  if (event) params.set('encontro', event);
  return `viajadoras:///convite?${params}`;
}

export function storeClick(href: string, page: URL, referrer = '') {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  let platform: 'ios' | 'android';
  if (
    url.hostname === 'apps.apple.com' &&
    url.pathname.endsWith('/id6755790482')
  ) {
    platform = 'ios';
  } else if (
    url.hostname === 'play.google.com' &&
    url.pathname === '/store/apps/details' &&
    url.searchParams.get('id') === 'com.viajadoras.app'
  ) {
    platform = 'android';
  } else {
    return null;
  }
  let source = page.pathname.replace(/\/$/, '') || '/';
  if (source === '/' && page.hash === '#baixar') {
    const params = page.searchParams;
    let origin =
      params.getAll('origem').length === 1 ? params.get('origem') : null;
    if (referrer) {
      const previous = new URL(referrer);
      origin = previous.origin === page.origin ? previous.pathname : null;
    }
    origin = origin?.replace(/\/$/, '') ?? null;
    const publicPages = new Set([
      '/blog',
      '/convite',
      '/ajuda',
      '/termos',
      '/privacidade',
      '/viajar-sozinha-mulher',
      '/viagens-para-mulheres',
      '/companhia-para-viajar',
      '/companhia-para-sair-goiania',
      '/grupo-para-viajar',
      '/viagem-em-grupo-mulheres-seguranca',
      '/sobre',
      '/parcerias',
    ]);
    if (
      origin &&
      (publicPages.has(origin) || /^\/blog\/[a-z0-9-]{1,150}$/.test(origin))
    ) {
      source = origin;
    }
  }
  return { platform, source };
}

export async function recordStoreClick(click: {
  platform: 'ios' | 'android';
  source: string;
}) {
  try {
    const response = await fetch(
      'https://api.viajadoras.com/api/v1/public/store-clicks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(click),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: true,
      },
    );
    if (!response.ok) {
      console.warn('A medição do clique na loja não foi aceita.');
      return String(response.status);
    }
  } catch {
    console.warn('Não foi possível medir o clique na loja.');
    return 'rede';
  }
}

// As lojas somam instalações por campanha. São poucas campanhas porque elas ocultam grupos pequenos.
export function storeCampaignUrl(
  href: string,
  pathname: string,
  homeVariant?: string,
): string | null {
  const store = storeClick(href, new URL('https://viajadoras.com'));
  if (!store) return null;
  const campaign = homeVariant
    ? `home_${homeVariant}`
    : pathname.startsWith('/blog/')
      ? 'blog'
      : 'paginas';
  const url = new URL(href);
  if (store.platform === 'ios') {
    // pt identifica a conta no App Store Connect, em Análise, Campanhas.
    url.search = new URLSearchParams({
      pt: '128327531',
      ct: campaign,
      mt: '8',
    }).toString();
    return url.href;
  }
  url.searchParams.delete('pcampaignid');
  url.searchParams.set(
    'referrer',
    `utm_source=site&utm_medium=web&utm_campaign=${campaign}`,
  );
  return url.href;
}

// "Baixar" vai direto à loja do aparelho; em computador continua nas opções da página.
export function deviceStoreUrl(
  userAgent: string,
  maxTouchPoints = 0,
): string | null {
  if (/android/i.test(userAgent)) return playStoreUrl;
  if (/iphone|ipad|ipod/i.test(userAgent)) return appStoreUrl;
  // iPadOS se apresenta como Mac, mas tem tela de toque.
  if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return appStoreUrl;
  return null;
}
