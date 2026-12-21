import sharp from 'sharp';
import { locais } from '../src/data/locais.ts';

const cores = ['#87422e', '#0b5955', '#5b315c', '#36536a'];
const guias = [
  { nome: 'pelo Brasil', slug: 'brasil' },
  ...locais.filter((c) => c.slug !== 'goiania'),
];
for (const [i, { nome, slug }] of guias.entries()) {
  const tinta = cores[i % 4];
  const azulejos = Array.from({ length: 12 }, (_, j) => {
    const x = 786 + (j % 3) * 138,
      y = 39 + Math.floor(j / 3) * 138;
    const angle = 90 * ((j + Math.floor(j / 3) + i) % 4);
    const cor = [tinta, '#db724c', '#e6ad4c', '#22746d'][(j + i) % 4];
    return `<g transform="translate(${x} ${y}) rotate(${angle} 69 69)">
    <path d="M0 0h138A138 138 0 0 1 0 138Z" fill="${cor}"/>
    <circle cx="34" cy="34" r="19" fill="#fff1da"/></g>`;
  }).join('');
  const svg = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
 <rect width="1200" height="630" fill="#fff1da"/>
 <path d="M0 0H745V630H0Z" fill="${tinta}"/>
 ${azulejos}
 <g fill="#fff8e9" font-family="Georgia" font-weight="bold">
 <text x="62" y="118" font-size="50">Viajadoras</text>
 <text x="62" y="305" font-size="68">Bora sair?</text>
 <text x="62" y="406" font-size="${nome.length > 12 ? 74 : 93}" fill="#ffcf89">${nome}</text>
 </g>
 <path stroke="#ffcf89" stroke-dasharray="8 9" stroke-width="3" d="M62 491H675"/>
 <text font-family="Arial" x="62" y="558" font-size="32" fill="#fff8e9">Ideias de passeios e convites para o grupo</text></svg>`;
  await sharp(Buffer.from(svg))
    .jpeg({ quality: 88 })
    .toFile(
      new URL(
        '../public/images/blog/convites/' + slug + '.jpg',
        import.meta.url,
      ).pathname,
    );
}
