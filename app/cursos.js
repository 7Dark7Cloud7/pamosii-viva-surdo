/* ============================================================================
   CURSOS — Academia Viva Surdo (cursos do YouTube, LGA oficial e pregações)
   ----------------------------------------------------------------------------
   Organiza trilhos práticos que pessoas surdas podem aprender no dia a dia:
     - LGA Oficial (aulas reais do canal Viva surdo em FONTE_LGA)
     - Informática, Excel & Canva (capacitação profissional)
     - Educação Financeira & Empreendedorismo
     - Pregações de Billy Graham (legendadas em português)
     - Exemplos interactivos instantâneos (0 MB: Vídeo Básico + Billy Graham)
   Tudo abre directamente no leitor #/video com o Sinalizador 3D em overlay.
   ============================================================================ */
(function (global) {
  'use strict';

  const CATS = [
    ['', 'Todos'],
    ['lga', 'LGA Oficial'],
    ['trabalho', 'Excel & Canva'],
    ['financas', 'Finanças'],
    ['fe', 'Billy Graham'],
    ['demo', 'Exemplos 0 MB'],
  ];

  const CAT_INFO = {
    lga: { titulo: 'Língua Gestual Angolana (LGA Oficial)', desc: 'Aulas reais do canal Viva Surdo para dominar o abecedário, números, família e dia a dia.' },
    trabalho: { titulo: 'Informática, Excel & Design (Canva)', desc: 'Competências digitais práticas para o trabalho, currículos, folhas de cálculo e cartazes.' },
    financas: { titulo: 'Educação Financeira & Autonomia', desc: 'Gestão do orçamento familiar, poupança e planeamento económico.' },
    fe: { titulo: 'Fé, Pregações & Reflexão (Billy Graham)', desc: 'Mensagens legendadas em português e sincronizadas com o kuzayIA Signer.' },
    demo: { titulo: 'Exemplos Interactivos (0 MB)', desc: 'Aulas rápidas sem gastar internet móvel para praticar em qualquer lugar.' },
  };

  const CURSOS_FIXOS = [
    {
      id: 'demo-basico',
      cat: 'demo',
      nivel: 'Iniciante · 0 MB',
      duracao: '0:26',
      titulo: 'Vídeo Básico — Dia a dia em Angola (LGA)',
      autor: 'Viva Surdo · Exemplo Interactivo',
      desc: 'Exemplo instantâneo sem gastar megas: saudações, família, escola, comida e despedida com o boneco 3D em overlay.',
      href: '#/video?demo=basico',
      cor: 'azul',
    },
    {
      id: 'demo-billy',
      cat: 'fe',
      nivel: 'Pregação · 0 MB',
      duracao: '0:38',
      titulo: 'Billy Graham — Fé, Esperança e Paz (Traduzido em Sinais)',
      autor: 'Exemplo Bíblico · Português',
      desc: 'Trecho clássico de Billy Graham traduzido em sinais de estudo com legendas sincronizadas e narração opcional em português.',
      href: '#/video?demo=billy',
      cor: 'indigo',
    },
    {
      id: 'yt-bg-jesus',
      cat: 'fe',
      nivel: 'Pregação · YouTube',
      duracao: 'YouTube',
      titulo: 'Billy Graham — Quem é Jesus Cristo? (Legendado PT)',
      autor: 'Samuel Produções · YouTube',
      yt: '6ATJ6avomUg',
      resumo: 'Quem é Jesus Cristo. Hoje falamos sobre fé, esperança, amor e paz no coração. Deus ajuda a família e traz luz para o caminho. Não tenhas medo, acredita e confia.',
      desc: 'Pregação clássica de Billy Graham em português para assistir com a sinalizadora em overlay.',
      cor: 'indigo',
    },
    {
      id: 'yt-bg-tempo',
      cat: 'fe',
      nivel: 'Pregação · YouTube',
      duracao: 'YouTube',
      titulo: 'Billy Graham — O Tempo (Legendado PT)',
      autor: 'The Gospel · YouTube',
      yt: 'fazEjZZljQY',
      resumo: 'Hoje é o dia importante. O tempo passa rápido na vida. Cada pessoa pode escolher fazer o bem, ajudar o amigo e caminhar com esperança.',
      desc: 'Mensagem sobre o valor do tempo e das escolhas na vida, pronta para acompanhar no leitor com overlay.',
      cor: 'indigo',
    },
    {
      id: 'yt-bg-ceu',
      cat: 'fe',
      nivel: 'Pregação · YouTube',
      duracao: 'YouTube',
      titulo: 'Billy Graham — Obstáculos ao Céu (Legendado PT)',
      autor: 'Palavras de Vida Eterna · YouTube',
      yt: '4WcQXsENBHQ',
      resumo: 'Muitas pessoas encontram problemas difíceis na vida. Mas com fé, verdade e coração aberto é possível vencer os obstáculos.',
      desc: 'Sermão legendado em português com sincronização automática de legendas quando disponíveis no YouTube.',
      cor: 'indigo',
    },
    {
      id: 'yt-excel-1',
      cat: 'trabalho',
      nivel: 'Trabalho · Iniciante',
      duracao: 'YouTube',
      titulo: 'Excel Básico — Aula 1: Fórmulas, Soma e Formatação',
      autor: 'Curso Rápido · YouTube',
      yt: 'bSnqCqt5-sY',
      resumo: 'Hoje vamos estudar computador e Excel. Aprende a somar números, organizar dinheiro numa tabela, guardar o ficheiro e trabalhar bem.',
      desc: 'Essencial para o mercado de trabalho: aprende tabelas, contas e organização de dados com apoio visual.',
      cor: 'verde',
    },
    {
      id: 'yt-excel-0',
      cat: 'trabalho',
      nivel: 'Trabalho · Guia',
      duracao: 'YouTube',
      titulo: 'Como Aprender Excel do Zero (Guia Atualizado)',
      autor: 'Curso de Excel Online · YouTube',
      yt: 'QQhXangMDNA',
      resumo: 'Começar do zero no computador. Aprender a abrir o programa, escrever palavras e números, fazer contas e preparar um relatório.',
      desc: 'Passo a passo visual para quem está a dar os primeiros passos em folhas de cálculo.',
      cor: 'verde',
    },
    {
      id: 'yt-canva-1',
      cat: 'trabalho',
      nivel: 'Design · Grátis',
      duracao: 'YouTube',
      titulo: 'Curso de Canva Completo para Iniciantes',
      autor: 'Darlan Evandro · YouTube',
      yt: 'jxWdkoWLKlg',
      resumo: 'Aprende a criar cartazes bonitos no Canva. Escolhe cores como azul, vermelho e amarelo, escreve o título e publica o teu trabalho.',
      desc: 'Design gráfico acessível e gratuito: cria cartazes, currículos e artes para redes sociais e negócios.',
      cor: 'turquesa',
    },
    {
      id: 'yt-canva-10',
      cat: 'trabalho',
      nivel: 'Design · Rápido',
      duracao: 'YouTube',
      titulo: 'Canva Grátis em 10 Minutos — Primeiros Passos',
      autor: 'Darlan Evandro · YouTube',
      yt: 's78NnXD4TgU',
      resumo: 'Em dez minutos aprende a abrir o Canva, escolher uma imagem bonita, mudar a cor e guardar o projecto no computador ou telemóvel.',
      desc: 'Aula curta e visual para começar a criar materiais gráficos imediatamente.',
      cor: 'turquesa',
    },
    {
      id: 'yt-fin-1',
      cat: 'financas',
      nivel: 'Finanças · Aula 1',
      duracao: 'YouTube',
      titulo: 'Educação Financeira — Organizando os seus Dados',
      autor: 'Poupação · YouTube',
      yt: 'LakjhD7SWRE',
      resumo: 'Organizar o dinheiro da casa e da família. Saber quanto entra, quanto se gasta no mercado, pagar contas e guardar para o futuro.',
      desc: 'Aprende a controlar receitas, despesas e poupança pessoal de forma simples.',
      cor: 'ouro',
    },
    {
      id: 'yt-fin-3',
      cat: 'financas',
      nivel: 'Finanças · Prático',
      duracao: 'YouTube',
      titulo: 'Educação Financeira Básica — A Regra dos 3 Fatores',
      autor: 'Manual da Evolução · YouTube',
      yt: 'HSXcvFVtsdM',
      resumo: 'Três regras simples para gerir dinheiro: trabalhar com plano, gastar menos do que ganhas e poupar todos os meses.',
      desc: 'Conceitos práticos de autonomia económica e planeamento financeiro.',
      cor: 'ouro',
    },
  ];

  let CAT = '';
  let PESQUISA = '';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function bridge() { return global.AGATHA_BRIDGE || {}; }

  function feitos() {
    const a = bridge().getA11y ? bridge().getA11y() : null;
    return Array.isArray(a && a.cursosFeitos) ? a.cursosFeitos : [];
  }

  function alternarFeito(id) {
    const b = bridge();
    const a = b.getA11y ? b.getA11y() : null;
    if (!a || !b.salvarA11y) return;
    const lista = Array.isArray(a.cursosFeitos) ? a.cursosFeitos.slice() : [];
    const idx = lista.indexOf(id);
    if (idx >= 0) lista.splice(idx, 1);
    else lista.push(id);
    a.cursosFeitos = lista;
    b.salvarA11y();
  }

  function aulasLgaOficiais() {
    const fonte = global.FONTE_LGA || {};
    const porVideo = new Map();
    Object.values(fonte).forEach((e) => {
      if (!e || !e.video || !e.aula) return;
      if (!porVideo.has(e.video)) {
        porVideo.set(e.video, {
          id: 'lga-' + e.video,
          cat: 'lga',
          nivel: 'LGA Oficial · Viva Surdo',
          duracao: 'Aula LGA',
          titulo: e.aula,
          autor: 'Canal Viva Surdo · YouTube',
          yt: e.video,
          palavras: [e.palavra],
          cor: 'azul',
        });
      } else {
        const item = porVideo.get(e.video);
        if (item.palavras.length < 10 && !item.palavras.includes(e.palavra)) {
          item.palavras.push(e.palavra);
        }
      }
    });
    return Array.from(porVideo.values()).map((c) => ({
      id: c.id,
      cat: c.cat,
      nivel: c.nivel,
      duracao: c.duracao,
      titulo: c.titulo,
      autor: c.autor,
      yt: c.yt,
      resumo: 'Aula de Língua Gestual Angolana. Hoje vamos aprender: ' + c.palavras.join(', ') + '.',
      desc: 'Sinais desta aula: ' + c.palavras.slice(0, 6).join(', ') + (c.palavras.length > 6 ? '…' : '.'),
      cor: c.cor,
    }));
  }

  function todosCursos() {
    return [...CURSOS_FIXOS, ...aulasLgaOficiais()];
  }

  function linkCurso(c) {
    if (c.href) return c.href;
    return '#/video?yt=' + encodeURIComponent(c.yt) +
      '&titulo=' + encodeURIComponent(c.titulo) +
      '&resumo=' + encodeURIComponent(c.resumo || '');
  }

  const THUMB_CACHE = {};
  function gerarFrameThumb(id, titulo, corA, corB, badge) {
    if (THUMB_CACHE[id]) return THUMB_CACHE[id];
    try {
      const c = document.createElement('canvas');
      c.width = 480; c.height = 270;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 480, 270);
      g.addColorStop(0, corA); g.addColorStop(1, corB);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 480, 270);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath(); ctx.arc(410, 55, 110, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(70, 240, 90, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(15,23,42,0.72)';
      ctx.fillRect(24, 24, 154, 28);
      ctx.fillStyle = '#E0F2FE';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(badge, 34, 43);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillText(String(titulo).slice(0, 30), 24, 152);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText('Língua Gestual · Legendado + Intérprete 3D', 24, 182);
      ctx.fillStyle = 'rgba(15,23,42,0.55)';
      ctx.fillRect(24, 212, 432, 34);
      ctx.fillStyle = '#93C5FD';
      ctx.fillRect(24, 212, 180, 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText('“Bom dia! Hoje vamos aprender com sinais…”', 34, 234);
      THUMB_CACHE[id] = c.toDataURL('image/jpeg', 0.85);
      return THUMB_CACHE[id];
    } catch (e) {
      return '';
    }
  }

  function renderUmCartao(c, conc) {
    const ok = conc.has(c.id);
    const src = c.yt
      ? 'https://i.ytimg.com/vi/' + esc(c.yt) + '/hqdefault.jpg'
      : gerarFrameThumb(
          c.id,
          c.id === 'demo-billy' ? 'Billy Graham — Fé e Esperança' : 'Vídeo Básico — Dia a dia',
          c.id === 'demo-billy' ? '#1E1B4B' : '#0F294A',
          c.id === 'demo-billy' ? '#4C1D95' : '#1D5CD6',
          c.id === 'demo-billy' ? 'PREGAÇÃO · 0 MB' : 'LGA BÁSICO · 0 MB'
        );
    const capa = `<div class="curso-capa"><img src="${src}" alt="" loading="lazy"><span class="curso-play-selo" aria-hidden="true">▶</span></div>`;
    return `
    <article class="curso-card cor-${esc(c.cor)}${ok ? ' feito' : ''}">
      ${capa}
      <div class="curso-corpo">
        <div class="curso-topo">
          <span class="curso-selo">${esc(c.nivel)}</span>
          <span class="curso-dur">${esc(c.duracao)}</span>
        </div>
        <h2 class="curso-tit">${esc(c.titulo)}</h2>
        <p class="curso-autor">${esc(c.autor)}</p>
        <p class="curso-desc">${esc(c.desc)}</p>
        <div class="curso-acoes">
          <a class="bt primario" href="${linkCurso(c)}">Assistir c/ kuzayIA Signer ▶</a>
          <button type="button" class="bt curso-check${ok ? ' on' : ''}" data-curso-ok="${esc(c.id)}" aria-pressed="${ok}">
            ${ok ? '✓ Concluída' : 'Concluir'}
          </button>
        </div>
      </div>
    </article>`;
  }

  function renderCartoes() {
    const q = PESQUISA.trim().toLowerCase();
    const lista = todosCursos().filter(c => {
      if (CAT && c.cat !== CAT) return false;
      if (!q) return true;
      return (c.titulo + ' ' + c.desc + ' ' + c.autor + ' ' + c.nivel).toLowerCase().includes(q);
    });
    if (!lista.length) return '<p class="vazio">Nenhum curso encontrado para este filtro.</p>';

    const conc = new Set(feitos());
    if (!CAT && !q) {
      const ordem = ['lga', 'trabalho', 'financas', 'fe', 'demo'];
      return ordem.map((catId) => {
        const itens = lista.filter(c => c.cat === catId);
        if (!itens.length) return '';
        const info = CAT_INFO[catId] || { titulo: catId, desc: '' };
        return `
        <section class="curso-grupo" aria-label="${esc(info.titulo)}">
          <div class="curso-grupo-cab">
            <div>
              <h2>${esc(info.titulo)} <span class="curso-grupo-num">${itens.length}</span></h2>
              <p>${esc(info.desc)}</p>
            </div>
            <button type="button" class="bt curso-grupo-ver" data-curso-cat="${esc(catId)}">Ver categoria →</button>
          </div>
          <div class="cursos-grid">
            ${itens.map(c => renderUmCartao(c, conc)).join('')}
          </div>
        </section>`;
      }).join('');
    }

    return `<div class="cursos-grid">${lista.map(c => renderUmCartao(c, conc)).join('')}</div>`;
  }

  function atualizarProgresso() {
    const todos = todosCursos();
    const conc = feitos().filter(id => todos.some(c => c.id === id)).length;
    const pct = todos.length ? Math.round((conc / todos.length) * 100) : 0;
    const lbl = $('#cursos-prog-lbl');
    const bar = $('#cursos-prog-bar');
    if (lbl) lbl.textContent = conc + ' de ' + todos.length + ' aulas concluídas (' + pct + '%)';
    if (bar) bar.style.width = pct + '%';
  }

  function vista() {
    const todos = todosCursos();
    const chips = CATS.map(([v, r]) => {
      const n = v ? todos.filter(c => c.cat === v).length : todos.length;
      return `<button type="button" class="chip${CAT === v ? ' on' : ''}" data-curso-cat="${esc(v)}">${esc(r)} (${n})</button>`;
    }).join('');
    const conc = feitos().filter(id => todos.some(c => c.id === id)).length;
    const pct = todos.length ? Math.round((conc / todos.length) * 100) : 0;

    return `
    <section class="entrada">
      <p class="kicker">Horizonte Futuro × Viva Surdo · Plataforma de Cursos</p>
      <h1>Cursos organizados por área com o kuzayIA Signer.</h1>
      <p class="sub">Explora aulas oficiais de LGA, Excel, Canva, Finanças ou pregações de Billy Graham — tudo categorizado e pronto para assistir com o intérprete 3D em overlay.</p>
    </section>

    <section class="acad-prog-card" aria-label="Progresso nos cursos">
      <div class="acad-prog-topo">
        <strong>O teu progresso de estudo</strong>
        <span id="cursos-prog-lbl">${conc} de ${todos.length} aulas concluídas (${pct}%)</span>
      </div>
      <div class="acad-prog-trilho"><div class="acad-prog-barra" id="cursos-prog-bar" style="width:${pct}%"></div></div>
    </section>

    <section class="painel busca">
      <label class="campo">
        <span class="rotulo">Procurar curso ou tema</span>
        <input id="cursos-busca" type="search" value="${esc(PESQUISA)}" placeholder="Ex.: Billy Graham, Excel, Canva, Abecedário…" autocomplete="off">
      </label>
      <div class="chips" id="cursos-cats">${chips}</div>
    </section>

    <section class="cursos-wrap" id="cursos-grid" aria-live="polite">
      ${renderCartoes()}
    </section>`;
  }

  function ligar() {
    const grid = $('#cursos-grid');
    $('#cursos-busca')?.addEventListener('input', (e) => {
      PESQUISA = e.target.value;
      if (grid) grid.innerHTML = renderCartoes();
    });
    const aplicarCat = (cat) => {
      CAT = cat || '';
      $$('#cursos-cats [data-curso-cat]').forEach(c => c.classList.toggle('on', c.dataset.cursoCat === CAT));
      if (grid) grid.innerHTML = renderCartoes();
    };
    $('#cursos-cats')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-curso-cat]');
      if (b) aplicarCat(b.dataset.cursoCat);
    });
    grid?.addEventListener('click', (e) => {
      const catBtn = e.target.closest('[data-curso-cat]');
      if (catBtn) {
        aplicarCat(catBtn.dataset.cursoCat);
        return;
      }
      const b = e.target.closest('[data-curso-ok]');
      if (!b) return;
      alternarFeito(b.dataset.cursoOk);
      grid.innerHTML = renderCartoes();
      atualizarProgresso();
    });
  }

  global.CURSOS_MODO = { vista, ligar, todosCursos };
})(window);
