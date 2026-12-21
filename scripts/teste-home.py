"""Acompanhamento privado do teste da home mobile. Consulte sob demanda."""
import argparse
import json
import math
import runpy
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

helpers = runpy.run_path(str(Path(__file__).with_name("acompanhamento-site.py")))
hogql, table = helpers["hogql"], helpers["table"]
TZ = ZoneInfo("America/Sao_Paulo")
GOAL = 360
REPORTS = Path(__file__).resolve().parents[2] / 'acervo/08-relatorios'
HISTORY_MAP = REPORTS / 'posthog-2026-12-18/index.html'
GROUPS = {"controle": "Controle", "d": "D"}
CHANNELS = ("ChatGPT", "Google", "Outras origens", "Sem origem")
BUTTONS = {
    "cabecalho": "Cabeçalho", "home_abertura": "Abertura", "home_roles": "Rolês",
    "home_fim": "Fim da home", "outra_pagina": "Outra página", "outro": "Outro bloco",
    "ausente": "Sem identificação",
}
ACTIONS = {
    "toque": ("Algum toque", "b.tipo='home_ab_tap'"),
    "cidades": ("Guias por cidade", "startsWith(b.acao,'cidade_') OR b.acao='guias_cidades'"),
    "datas": ("Datas da viagem", "b.acao='guia_datas'"),
    "verificacao": ("Verificação", "b.acao='verificacao'"),
    "interesses": ("Amizades, hobbies ou shows", "b.acao IN ('guia_hobbies','guia_amigas','guia_show')"),
    "faq": ("Pergunta aberta", "b.acao='faq_aberta'"),
    "ajuda": ("Ajuda", "b.acao='ajuda'"),
    "menu": ("Menu aberto", "b.acao='menu_aberto'"),
    "lista": ("Lista de cidades aberta", "b.acao='cidades_abertas'"),
}
PERIOD = """timestamp >= toDateTime('2026-12-18 00:00:00','America/Sao_Paulo')
    AND timestamp < toDateTime('{end}','America/Sao_Paulo')
    AND properties.$host IN ('viajadoras.com','www.viajadoras.com')"""
EXPOSURE = """event='home_ab_exposure' AND properties.$pathname='/'
    AND properties.home_test='home_mobile_v1'"""
VALID = """ifNull(properties.$session_id,'') != ''
    AND ifNull(properties.home_variant,'') IN ('controle','d')"""


def collect(end):
    period = PERIOD.format(end=end.strftime("%Y-%m-%d %H:%M:%S"))
    # O agrupamento por sessão fica dentro do PostHog. Nenhum identificador sai na resposta.
    by_session = ", ".join(
        f"countIf(b.hora > a.inicio AND ({condition})) AS fez_{key}"
        for key, (_, condition) in ACTIONS.items()
    )
    totals = ", ".join(f"countIf(fez_{key}>0) AS {key}" for key in ACTIONS)
    rows = hogql(f"""
      SELECT grupo, plataforma, botao, canal, count() AS sessoes,
        countIf(converteu > 0) AS cliques, countIf(versoes > 1) AS trocas,
        {totals}
      FROM (
        SELECT a.sid, a.grupo AS grupo, a.plataforma AS plataforma,
          if(ifNull(o.origem,'')='', 'Sem origem', o.origem) AS canal,
          a.versoes AS versoes, countIf(b.hora > a.inicio AND b.tipo='store_click') AS converteu,
          {by_session},
          argMinIf(b.cta, b.hora, b.hora > a.inicio AND b.tipo='store_click') AS botao
        FROM (
          SELECT properties.$session_id AS sid, min(timestamp) AS inicio,
            argMin(properties.home_variant, timestamp) AS grupo,
            argMin(if(properties.$os IN ('Android','iOS'), properties.$os, 'Outra'), timestamp) AS plataforma,
            uniqExact(properties.home_variant) AS versoes
          FROM events WHERE {period} AND {EXPOSURE} AND {VALID}
          GROUP BY sid
        ) AS a
        LEFT JOIN (
          SELECT properties.$session_id AS sid, argMin(multiIf(
            lower(ifNull(properties.utm_source,'')) IN ('chatgpt.com','chatgpt','chat.openai.com'), 'ChatGPT',
            lower(ifNull(properties.utm_source,'')) IN ('google','google.com','google.com.br','googleads'), 'Google',
            ifNull(properties.utm_source,'')!='', 'Outras origens',
            properties.$referring_domain IN ('chatgpt.com','chat.openai.com','www.chatgpt.com'), 'ChatGPT',
            properties.$referring_domain IN ('google.com','www.google.com','google.com.br','www.google.com.br','com.google.android.googlequicksearchbox'), 'Google',
            ifNull(properties.$referring_domain,'') IN ('','$direct','viajadoras.com','www.viajadoras.com'), 'Sem origem',
            'Outras origens'), timestamp) AS origem
          FROM events WHERE {period} AND event='$pageview'
          GROUP BY sid
        ) AS o ON a.sid=o.sid
        LEFT JOIN (
          SELECT properties.$session_id AS sid, timestamp AS hora, event AS tipo,
            if(event='site_action', properties.acao, '') AS acao,
            if(properties.$pathname != '/', 'outra_pagina',
              if(ifNull(properties.cta,'') = '', 'ausente',
                 if(properties.cta IN {tuple(BUTTONS)}, properties.cta, 'outro'))) AS cta
          FROM events WHERE {period} AND (event='store_click'
            OR (event IN ('site_action','home_ab_tap') AND properties.$pathname='/'))
        ) AS b ON a.sid=b.sid
        GROUP BY a.sid, a.grupo, a.plataforma, a.versoes, o.origem
      ) GROUP BY grupo, plataforma, botao, canal LIMIT 1000
    """)
    audit = hogql(f"""
      SELECT countIf({EXPOSURE}) AS exposicoes,
        countIf({EXPOSURE} AND ifNull(properties.$session_id,'')='') AS sem_sessao,
        countIf({EXPOSURE} AND ifNull(properties.home_variant,'') NOT IN ('controle','d')) AS sem_grupo,
        countIf(event='home_ab_exposure' AND properties.$pathname='/'
          AND ifNull(properties.home_test,'')='') AS sem_teste,
        countIf(event='store_click' AND ifNull(properties.$session_id,'')='') AS cliques_sem_sessao
      FROM events WHERE {period} AND event IN ('home_ab_exposure','store_click')
    """)[0]
    return rows, audit


def percent(value):
    return f"{value:.1%}".replace(".", ",")


def rate(clicks, total):
    if not total:
        return {"taxa": "—", "intervalo": "—"}
    p, z = clicks / total, 1.959964
    # Intervalo de Wilson a 95%, inclusive com zero cliques.
    middle = (p + z*z / (2*total)) / (1 + z*z / total)
    half = z * math.sqrt(p*(1-p) / total + z*z / (4*total**2)) / (1 + z*z / total)
    return {"taxa": percent(p), "intervalo": f"{percent(max(0, middle-half))} a {percent(min(1, middle+half))}"}


def summarize(rows, audit, end):
    groups, platforms, buttons, alerts = [], [], [], []
    actions = {key: {"tema": name} for key, (name, _) in ACTIONS.items()}
    for group, label in GROUPS.items():
        selected = [r for r in rows if r["grupo"] == group]
        total = sum(r["sessoes"] for r in selected)
        clicks = sum(r["cliques"] for r in selected)
        groups.append(dict(grupo=label, sessoes=total, cliques=clicks, **rate(clicks, total),
                           faltam=max(0, GOAL - total)))
        for key in ACTIONS:
            count = sum(r[key] for r in selected)
            if group == "controle" and key in ("menu", "lista"):
                actions[key][group] = "Não se aplica"
            else:
                actions[key][group] = f"{count} ({percent(count/total)})" if total else "—"
        for os in ("Android", "iOS", "Outra"):
            data = [r for r in selected if r["plataforma"] == os]
            if data:
                n, k = sum(r["sessoes"] for r in data), sum(r["cliques"] for r in data)
                platforms.append(dict(grupo=label, plataforma=os, sessoes=n, cliques=k, **rate(k, n)))
        for key, name in BUTTONS.items():
            count = sum(r["cliques"] for r in selected if r["botao"] == key)
            if count:
                buttons.append(dict(grupo=label, bloco=name, cliques=count, parcela=percent(count/clicks)))
    sources = []
    for channel in CHANNELS:
        for group, label in GROUPS.items():
            matches = [r for r in rows if r['grupo']==group and r['canal']==channel]
            n = sum(r['sessoes'] for r in matches)
            k = sum(r['cliques'] for r in matches)
            sources.append(dict(canal=channel, grupo=label, sessoes=n, cliques=k, **rate(k,n)))
    switched = sum(r["trocas"] for r in rows)
    if switched:
        alerts.append(f"Sessões que viram as duas versões e ficaram no primeiro grupo válido — {switched}.")
    for key, message in (
        ("sem_sessao", "Exposições sem sessão"),
        ("sem_grupo", "Exposições sem versão válida"),
        ("sem_teste", "Exposições na home sem identificação do teste"),
        ("cliques_sem_sessao", "Cliques sem sessão em todo o site, sem atribuição possível"),
    ):
        if audit[key]:
            alerts.append(f"{message} — {audit[key]}.")
    left, right = (g["sessoes"] for g in groups)
    n = left + right
    if not n:
        alerts.append("Ainda não há sessões com exposição válida. Confira a ativação e a coleta antes de interpretar.")
    elif (left - right)**2 > 6.635 * n:
        alerts.append("Divisão distante de 50/50. Revise a atribuição e a coleta antes de comparar as taxas.")
    return dict(ate=end.strftime("%d/%m/%Y às %H:%M:%S"), grupos=groups, plataformas=platforms, origens=sources,
                acoes=list(actions.values()), primeiro_clique=buttons, qualidade={**audit, "trocas": switched}, avisos=alerts)


def render(data, map_link='../posthog-2026-12-18/index.html'):
    metrics = [("sessoes", "Sessões"), ("cliques", "Com clique"), ("taxa", "Taxa"), ("intervalo", "IC 95%")]
    group = [("grupo", "Versão")]
    alerts = "".join(f"<li>{message}</li>" for message in data["avisos"])
    notice = f"<ul>{alerts}</ul>" if alerts else ""
    return f"""<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Viajadoras · Teste da home</title>
<style>
body{{margin:auto;max-width:58rem;padding:1.5rem 1rem 3rem;font:1rem/1.55 system-ui;color:#262338;background:#fcfbf8}}
h1,h2{{letter-spacing:-.03em;line-height:1.15;color:#32216b}}h2{{margin:2rem 0 .7rem;font-size:1.3rem}}
p{{max-width:74ch}}small{{color:#504c66}}ul{{background:#fff1cd;padding:1rem 2rem;border-radius:.75rem}}
section{{overflow:auto}}table{{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}}
td,th{{padding:.7rem;text-align:right;border-bottom:1px solid #e3deef}}th{{background:#ede8fc}}
td:first-child,th:first-child{{text-align:left}}@media(max-width:600px){{td,th{{padding:.4rem .25rem;font-size:.82rem}}}}
</style><main><small>VIAJADORAS · RELATÓRIO PRIVADO · HOME MOBILE V1</small>
<h1>Da home ao clique na loja</h1>
<nav><a href="https://viajadoras.com/?previa=controle" target="_blank" rel="noreferrer">Abrir controle</a> · <a href="https://viajadoras.com/?previa=d" target="_blank" rel="noreferrer">Abrir D</a> · Prévias fora da amostra</nav>
<nav><a href="#botoes">Botões por versão</a> · <a href="#mapas">Toques do teste</a> · <a href="#historico">Últimos 28 dias</a> · <a href="{map_link}">Mapa histórico</a></nav>
<p>Teste iniciado em 18/12/2026. Dados até {data['ate']} no horário de Brasília.</p>
<p>{data['qualidade']['exposicoes']} exposições registradas no teste. Cada sessão conta uma vez, na primeira exposição válida. A meta é de {GOAL} sessões por versão.</p>{notice}
<section>{table(data['grupos'],group+metrics+[('faltam','Faltam')])}</section>
<p>Contamos sessões com ao menos um clique na loja depois da exposição, em qualquer página do site na mesma sessão. Cliques podem ocorrer até o fim da sessão, inclusive após este relatório. Instalações e cadastros ficam fora desta medida.</p>
<h2>Os outros caminhos continuam acessíveis?</h2>
<section>{table(data['acoes'],[('tema','Ação na home'),('controle','Controle'),('d','D')])}</section>
<p>Cada célula mostra o número de sessões com a ação e a fração das sessões expostas à versão. Uma sessão pode aparecer em vários temas. Quedas podem indicar que os links ficaram difíceis de achar ou que a página já responde à dúvida. Esses dados não revelam quem se sentiu excluída.</p>
<h2>Por onde chegaram?</h2>
<section>{table(data['origens'],[('canal','Origem')]+group+metrics)}</section>
<p>O parâmetro utm_source da primeira página da sessão tem prioridade sobre a referência do navegador. Links podem ser encaminhados e alguns aplicativos omitem a origem. A tabela mede visitas com exposição ao teste e cliques posteriores. Não comprova anúncios, citações nem instalações.</p>
<h2>Plataforma na primeira exposição</h2>
<section>{table(data['plataformas'],group+[('plataforma','Sistema')]+metrics)}</section>
<h2>Onde aconteceu o primeiro clique</h2>
<section>{table(data['primeiro_clique'],group+[('bloco','Bloco'),('cliques','Sessões com clique'),('parcela','Fatia dos cliques da versão')])}</section>
<p>A fatia usa as sessões com clique como base.</p>
<h2 id="botoes">Quem viu o botão e clicou na loja?</h2>
<section>{table(data['botoes'],group+[('bloco','Bloco'),('viu','Viram'),('clicou','Clicaram'),('taxa','Taxa'),('sem_vista','Clique sem visão registrada')])}</section>
<p>Contamos cada sessão uma vez por bloco da home, após a primeira exposição à versão. O bloco aparece quando ao menos metade de um botão fica visível ou quando há um clique. A taxa conta quem clicou na loja nesse bloco entre quem o viu. Abrir as opções de download não conta como clique na loja.</p>
{maps(data['comportamento']) if 'comportamento' in data else ''}
<h2 id="historico">Home inteira nos últimos 28 dias</h2>
<p>Este recorte inclui todas as versões e visitas anteriores ao teste. A divisão usa a largura da janela. O mapa do PostHog arredonda as posições e larguras em intervalos de 16 px.</p>
<section>{table(data['historico'], [('tela','Largura'),('visitas','Visualizações'),('loja','Cliques nas lojas'),('cliques','Cliques no mapa'),('sem_efeito','Sem resposta'),('repetidos','Em sequência'),('movimentos','Movimentos')])}</section>
<small>O PostHog sinaliza possíveis cliques sem resposta e sequências rápidas no mesmo local. As contagens podem se sobrepor. Um sinal isolado não confirma erro.</small>
<h3>Profundidade de rolagem</h3>
<section>{table(data['historico'], [('tela','Largura'),('saidas','Saídas medidas'),('metade','Atingiram 50%'),('fundo','Atingiram 90%')])}</section>
<p><a href="{map_link}">Explorar o mapa histórico de cliques, movimentos e possíveis falhas</a> · 20/11 a 17/12/2026. Este mapa fixo mostra a home anterior ao teste.</p>
<h2>Limites da leitura</h2>
<p>O intervalo de Wilson de 95% descreve cada taxa. Parte das sessões pode ser da mesma pessoa. O relatório serve para monitorar a coleta e não declara uma vencedora. As divisões por sistema e botão são exploratórias.</p>
<p>O alerta de distribuição compara as sessões com a divisão 50/50 pelo qui-quadrado acima de 6,635. É um aviso para investigar, pois o sorteio por aba pode diferir da divisão por sessão. Exposições sem sessão ou versão válida ficam de fora e podem gerar mais de um alerta.</p>
</main></html>"""



def extra(end):
    where = PERIOD.format(end=end.strftime("%Y-%m-%d %H:%M:%S")) + """
      AND properties.$pathname='/' AND properties.home_test='home_mobile_v1'
      AND properties.home_variant IN ('controle','d')"""
    taps = hogql(f"""SELECT properties.home_variant as grupo,
        toInt(properties.x16) as x, toInt(properties.y16) as y, toInt(properties.w16) as largura,
        count() as n FROM events WHERE {where} AND event='home_ab_tap'
        GROUP BY grupo,x,y,largura ORDER BY n DESC LIMIT 10000""")
    perf = hogql(f"""SELECT properties.home_variant as grupo,
      countIf(event='$pageleave' AND properties.$prev_pageview_max_scroll_percentage IS NOT NULL) as saidas,
      countIf(event='$pageleave' AND toFloat(properties.$prev_pageview_max_scroll_percentage)>=0.5) as metade,
      countIf(properties.$web_vitals_LCP_value IS NOT NULL) as medicoes,
      quantile(0.75)(toFloat(properties.$web_vitals_LCP_value)) as lcp
      FROM events WHERE {where} AND event IN ('$pageleave','$web_vitals') GROUP BY grupo""")
    rows = []
    for group,label in GROUPS.items():
        points = [[r['x'],r['y'],r['largura'],r['n']] for r in taps
                  if r['grupo']==group and r['largura'] and r['x'] is not None and r['y'] is not None]
        perfrow = next((r for r in perf if r['grupo']==group), {})
        rows.append(dict(grupo=label, pontos=points, saidas=perfrow.get('saidas',0),
                         metade=perfrow.get('metade',0), medicoes=perfrow.get('medicoes',0),
                         lcp=perfrow.get('lcp')))
    return rows


def maps(rows):
    import base64
    folder = REPORTS / 'teste-home-2026-12-18'
    output = """<h2>Rolagem e carregamento</h2>"""
    data = []
    for row in rows:
        exits = row['saidas']
        data.append(dict(grupo=row['grupo'], saidas=exits,
                         metade=percent(row['metade']/exits) if exits else "—",
                         lcp=f"{row['lcp']/1000:.2f} s".replace('.',',') if row['medicoes'] and row['lcp'] else "—",
                         medicoes=row['medicoes']))
    output += table(data,[('grupo','Versão'),('saidas','Saídas medidas'),('metade','Rolou ≥ 50%'),
                          ('medicoes','Medições'),('lcp','LCP p75')])
    output += """<small>Somente saídas com profundidade conhecida. O LCP indica em quanto tempo o maior elemento de conteúdo apareceu em 75% das medições.</small>
    <h2 id="mapas">Mapa de toques do teste</h2>
    <p>As posições são aproximadas em uma referência de 375 px. Mudanças na largura, menus abertos e o cabeçalho fixo do controle podem deslocar pontos. Compare os cliques em botões pela tabela. O mapa conta até 30 toques por abertura.</p>
    <details><summary style="cursor:pointer">Comparar os mapas das duas versões</summary>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,375px));gap:14px;justify-content:center">"""
    for key,row in zip(GROUPS,rows):
        path = folder / (key+'.jpg')
        if not path.is_file():
            continue
        image = base64.b64encode(path.read_bytes()).decode()
        points = row['pontos']
        total = sum(p[3] for p in points)
        output += f"""<div><h3>{row['grupo']} · {total} toques</h3>
        <div style="position:relative"><img alt="Home {row['grupo']}" style="display:block;width:100%" src="data:image/jpeg;base64,{image}">
        <canvas style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" data-points='{json.dumps(points)}'></canvas></div></div>"""
    return output + """</div></details><script>
    for (const canvas of document.querySelectorAll('canvas')){
      const img=canvas.previousElementSibling;
      img.decode().then(()=>{
        const ctx=canvas.getContext('2d');
        canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
        for(const [left,y,width,n] of JSON.parse(canvas.dataset.points)){
          const x=left*canvas.width/width, radius=20;
          const c=ctx.createRadialGradient(x,y,0,x,y,radius);
          c.addColorStop(0,'rgba(255,32,60,0.88)');c.addColorStop(.45,'rgba(255,168,0,0.55)');c.addColorStop(1,'rgba(255,210,0,0)');
          ctx.globalAlpha=Math.min(1,.48+n*.12);ctx.fillStyle=c;ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
        }
      });
    }</script>"""


def button_stats(end):
    period = PERIOD.format(end=end.strftime("%Y-%m-%d %H:%M:%S"))
    # A mesma sessão pode ver vários blocos, mas só conta uma vez por bloco.
    rows = hogql(f"""
      SELECT grupo, bloco, countIf(vistas>0) AS viu,
        countIf(vistas>0 AND cliques>0 AND ultimo>=primeira) AS clicou,
        countIf(vistas=0 AND cliques>0) AS sem_vista
      FROM (
        SELECT a.sid AS sessao, a.grupo AS grupo, b.cta AS bloco,
          countIf(b.tipo='download_cta_view') AS vistas,
          minIf(b.hora,b.tipo='download_cta_view') AS primeira,
          countIf(b.tipo='store_click') AS cliques,
          maxIf(b.hora,b.tipo='store_click') AS ultimo
        FROM (
          SELECT properties.$session_id AS sid, min(timestamp) AS inicio,
            argMin(properties.home_variant,timestamp) AS grupo
          FROM events WHERE {period} AND {EXPOSURE} AND {VALID} GROUP BY sid
        ) AS a
        INNER JOIN (
          SELECT properties.$session_id AS sid, properties.home_variant AS variante,
            timestamp AS hora, event AS tipo, properties.cta AS cta
          FROM events WHERE {period} AND properties.$pathname='/'
            AND properties.home_test='home_mobile_v1'
            AND event IN ('download_cta_view','store_click')
        ) AS b ON a.sid=b.sid
        WHERE a.grupo=b.variante AND b.hora>=a.inicio
        GROUP BY a.sid, a.grupo, b.cta
      ) GROUP BY grupo, bloco
    """)
    output = []
    for group, label in GROUPS.items():
        for block in ('cabecalho', 'home_abertura', 'home_roles', 'home_fim'):
            if group == 'd' and block in ('cabecalho', 'home_roles'):
                continue
            row = next((r for r in rows if r['grupo']==group and r['bloco']==block), {})
            n, k = row.get('viu', 0), row.get('clicou', 0)
            output.append(dict(grupo=label, bloco=BUTTONS[block], viu=n, clicou=k,
                               sem_vista=row.get('sem_vista', 0), **rate(k,n)))
    return output


def home_history(end):
    # As coordenadas do PostHog vêm em unidades de scale_factor pixels.
    period = f"timestamp >= toDateTime('{end:%Y-%m-%d %H:%M:%S}','America/Sao_Paulo') - INTERVAL 28 DAY AND timestamp < toDateTime('{end:%Y-%m-%d %H:%M:%S}','America/Sao_Paulo')"
    types = hogql(f"""
      SELECT if(viewport_width*scale_factor<768,'estreita','ampla') AS tela,
        countIf(type='click') AS cliques, countIf(type='deadclick') AS sem_efeito,
        countIf(type='rageclick') AS repetidos, countIf(type='mousemove') AS movimentos
      FROM heatmaps WHERE {period} AND domain(current_url) IN ('viajadoras.com','www.viajadoras.com')
        AND path(current_url)='/' AND viewport_width>0 GROUP BY tela
    """)
    depths = hogql(f"""
      SELECT if(toInt(properties.$viewport_width)<768,'estreita','ampla') AS tela,
        countIf(event='$pageview') AS visitas, countIf(event='store_click') AS loja,
        countIf(event='$pageleave' AND properties.$prev_pageview_max_scroll_percentage IS NOT NULL) AS saidas,
        countIf(event='$pageleave' AND toFloat(properties.$prev_pageview_max_scroll_percentage)>=0.5) AS metade,
        countIf(event='$pageleave' AND toFloat(properties.$prev_pageview_max_scroll_percentage)>=0.9) AS fundo
      FROM events WHERE {period} AND properties.$host IN ('viajadoras.com','www.viajadoras.com')
        AND properties.$pathname='/' AND event IN ('$pageview','$pageleave','store_click')
        AND toInt(properties.$viewport_width)>0 GROUP BY tela
    """)
    result = []
    for key, label in [('estreita','Até 767 px'),('ampla','768 px ou mais')]:
        row = dict(tela=label)
        for source in (types, depths):
            raw = next((r for r in source if r['tela']==key), {})
            row.update({k:v for k,v in raw.items() if k!='tela'})
        for field in ('metade','fundo'):
            row[field] = percent(row[field]/row['saidas']) if row.get('saidas') else '—'
        result.append(row)
    return result


def report(end):
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=3) as pool:
        experiment = pool.submit(collect, end)
        other = {
            'comportamento': (pool.submit(extra, end), 'toques e desempenho'),
            'botoes': (pool.submit(button_stats, end), 'botões de download'),
            'historico': (pool.submit(home_history, end), 'histórico da home'),
        }
        data = summarize(*experiment.result(), end)
        for key, (future, label) in other.items():
            try:
                data[key] = future.result()
            except Exception:
                data[key] = []
                data["avisos"].append(f"Consulta indisponível para {label}. Os demais resultados continuam disponíveis.")
    return data


def serve(port):
    from http.server import BaseHTTPRequestHandler, HTTPServer
    import time
    cache = {}
    class Panel(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.headers.get('Host') != f'127.0.0.1:{port}' or self.path not in ('/', '/mapa/'):
                self.send_error(404)
                return
            if self.path == '/mapa/':
                if not HISTORY_MAP.is_file():
                    self.send_error(404)
                    return
                body = HISTORY_MAP.read_bytes()
            else:
                if time.monotonic() >= cache.get('until',0):
                    try:
                        cache['body'] = render(report(datetime.now(TZ)), '/mapa/').encode()
                        cache['until'] = time.monotonic()+60
                    except Exception:
                        self.send_error(503,'Consulta temporariamente indisponivel')
                        return
                body = cache['body']
            self.send_response(200)
            self.send_header('Content-Type','text/html; charset=utf-8')
            self.send_header('Cache-Control','no-store')
            self.send_header('X-Frame-Options','DENY')
            self.send_header('Content-Length',str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    HTTPServer(('127.0.0.1',port),Panel).serve_forever()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, help="Arquivo privado de saída em HTML")
    parser.add_argument("--serve", type=int, help="Servir painel local na porta informada, com cache de um minuto")
    args = parser.parse_args()
    if args.serve:
        serve(args.serve)
        return
    end = datetime.now(TZ)
    data = report(end)
    if args.html:
        args.html.write_text(render(data), encoding="utf-8")
    else:
        print(json.dumps(data, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
