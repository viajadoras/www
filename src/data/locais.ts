export const locais = [
  ['Belo Horizonte', 'belo-horizonte'],
  ['Brasília', 'brasilia'],
  ['Curitiba', 'curitiba'],
  ['Goiânia', 'goiania'],
  ['Recife', 'recife'],
  ['Rio de Janeiro', 'rio-de-janeiro'],
  ['Salvador', 'salvador'],
  ['São Paulo', 'sao-paulo'],
].map(([nome, slug]) => ({
  nome,
  slug,
  url:
    slug === 'goiania'
      ? '/companhia-para-sair-goiania/'
      : '/blog/fazer-amigas-' + slug + '/',
}));
