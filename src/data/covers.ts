import cinema from '../assets/images/afinidades/cine.webp';
import caminhada from '../assets/images/afinidades/corrida.webp';
import feiraCeramica from '../assets/images/afinidades/empreendedoras.webp';
import { getImage } from 'astro:assets';
import roda from '../assets/images/encontro/roda.jpg';
import feira from '../assets/images/abertura/feira.webp';
import show from '../assets/images/show-com-amigas.jpg';

// Use a mesma capa horizontal nos cartões, no artigo e ao compartilhar.
const festival = await getImage({
  src: show,
  width: 1200,
  height: 630,
  fit: 'cover',
  format: 'jpg',
  quality: 82,
});

const meetup = await getImage({
  src: roda,
  width: 1200,
  height: 630,
  fit: 'cover',
  format: 'jpg',
  quality: 82,
});

export function coverUrl(path: string) {
  if (path === 'cineclube') return cinema.src;
  if (path === 'corrida') return caminhada.src;
  if (path === 'ceramica') return feiraCeramica.src;
  if (path === 'feira') return feira.src;
  if (path === 'roda-pomar') return meetup.src;
  return path === 'show-com-amigas' ? festival.src : path;
}

// O arquivo da prévia social continua disponível no endereço original.
// Para telas menores, deixe o Astro gerar e armazenar só as larguras usadas.
const originals = import.meta.glob<ImageMetadata>(
  ['/public/images/blog/cenas/*.jpg', '/public/images/blog/convites/*.jpg',
   '/public/images/blog/*.webp', '/public/images/blog/goiania-sem-carro.jpg', '/public/images/sao-paulo.webp'],
  { import: 'default', eager: true },
);

const byName = new Map([
  ['cineclube', cinema], ['corrida', caminhada], ['ceramica', feiraCeramica],
  ['feira', feira], ['roda-pomar', roda], ['show-com-amigas', show],
]);

export async function coverSrcset(path: string, compact = false) {
  const src = byName.get(path) ?? originals['/public' + path];
  if (!src?.width) return undefined;
  const crop = path === 'roda-pomar' || path === 'show-com-amigas';
  const { srcSet } = await getImage({
    src, format: 'webp', quality: 76,
    ...(crop ? { width: 1200, height: 630, fit: 'cover' as const } : {}),
    widths: compact ? [160, 320] : [400, 520, 680, 840, 1040, 1200],
  });
  return srcSet.attribute;
}
