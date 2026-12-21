// O template é inerte. Só a versão sorteada permanece no DOM e recebe eventos.
(() => {
  const template = document.getElementById('home-d');
  const root = document.documentElement;
  const { homeTest, homeVariant } = root.dataset;
  if (homeVariant === 'd') {
    try {
      const page = template.content;
      if (!page.querySelector('main#conteudo h1') || !page.querySelector('#baixar')) return;
      const original = document.querySelectorAll('body > header, body > main, body > footer');
      if (original.length !== 3) return;
      template.before(page);
      if (location.hash === '#cidades') document.querySelector('details#cidades')?.setAttribute('open', '');
      for (const element of original) element.remove();
      document.getElementById('home-faq-schema')?.remove();
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#fffbef');
    } finally {
      if (!document.querySelector('.home-d')) {
        delete root.dataset.homeTest;
        delete root.dataset.homeVariant;
      }
      delete root.dataset.homePending;
    }
  }
  template.remove();
  if (!homeTest || !homeVariant) return;

  // Uma exposição por documento visível. A análise deduplica por sessão do PostHog.
  function expose() {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', expose);
    const data = { home_test: homeTest, home_variant: homeVariant, pagina: '/' };
    if (window.posthog?.capture) window.posthog.capture('home_ab_exposure', data);
    else if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
      console.info('[Medição local]', 'home_ab_exposure', data);
    }
  }
  document.addEventListener('visibilitychange', expose);
  expose();
})();
