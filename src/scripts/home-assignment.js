// Executado no <head> antes do PostHog. Não cria identificador de pessoa.
(() => {
  const root = document.documentElement;
  const key = 'home_mobile_v1';
  const production = ['viajadoras.com', 'www.viajadoras.com'].includes(location.hostname);
  const params = new URLSearchParams(location.search);
  const preview = params.get('previa') || (!production && params.get('home'));
  const valid = (v) => v === 'controle' || v === 'd';
  if (!production && preview === 'off') return;
  let variant;
  if (valid(preview)) {
    // A prévia não lê nem altera o sorteio real da aba.
    root.dataset.homePreview = 'true';
    variant = preview;
  } else {
    if (!/iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent)) return;
    try {
      variant = sessionStorage.getItem(key);
      if (!valid(variant)) {
        variant = crypto.getRandomValues(new Uint8Array(1))[0] < 128 ? 'controle' : 'd';
        sessionStorage.setItem(key, variant);
      }
    } catch {
      return;
    }
  }
  if (!root.dataset.homePreview) root.dataset.homeTest = key;
  root.dataset.homeVariant = variant;
  if (variant === 'd') {
    root.dataset.homePending = '';
    // Se o documento não terminar de carregar, exibir a página original.
    window.addEventListener('DOMContentLoaded', () => {
      if (root.hasAttribute('data-home-pending')) {
        delete root.dataset.homePending;
        delete root.dataset.homeVariant;
        delete root.dataset.homeTest;
      }
    }, { once: true });
  }
})();
