import { expect, test } from 'bun:test';
import { readFile, readdir } from 'node:fs/promises';
const dist = new URL('../dist/', import.meta.url);
test('convites levam à página certa sem enviar dados de quem convida', async () => {
  const guides = (
    await readdir(new URL('blog/', dist), { withFileTypes: true })
  ).filter((i) => i.isDirectory());
  for (const [route, kind] of [
    ['/', 'cafe'],
    ['/companhia-para-sair-goiania/', 'goiania'],
    ...guides.map((g) => ['/blog/' + g.name + '/', 'guia']),
  ]) {
    const html = await readFile(
      new URL(route.slice(1) + 'index.html', dist),
      'utf8',
    );
    const template = html.match(/<template id="home-d">([\s\S]*?)<\/template>/);
    const versions = template
      ? [html.replace(template[0], ''), template[1]]
      : [html];
    for (const version of versions) {
      const links = [
        ...version.matchAll(/href="(https:\/\/wa\.me\/\?text=[^"]+)"/g),
      ];
      expect(links.length).toBe(1);
      const message = new URL(links[0][1]).searchParams.get('text');
      expect(message.split('\n').at(-1)).toBe(
        'https://viajadoras.com' +
          route +
          '?utm_source=whatsapp&utm_medium=referral&utm_campaign=amiga_' +
          kind +
          (kind === 'goiania' ? '#convites' : ''),
      );
      expect(version).toContain('data-action="whatsapp_' + kind + '"');
    }
    if (kind === 'goiania') {
      expect(html.match(/data-copy-plan/g)?.length).toBeGreaterThanOrEqual(3);
      expect(html).toContain('id="convites"');
      expect(html).toContain('Foto de Cristina Dourado');
    }
  }
});
