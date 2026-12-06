/* ============================================================================
   VIDEO — Leitor de vídeos e filmes com janela overlay da sinalizadora 3D.
   ----------------------------------------------------------------------------
   Tudo corre localmente no aparelho do utilizador:
     1. Abre qualquer vídeo (.mp4, .m4v, .mov, .webm, .ogv, .mkv, .avi) e
        legendas (.srt, .vtt, .ass, .ssa), juntos, numa pasta ou por arrasto.
     2. Extrai legendas embutidas dentro de MP4/MOV (faixas ISO-BMFF tx3g) e
        trilhas HTML5 textTracks sem enviar o ficheiro para lado nenhum.
     3. Mostra a sinalizadora 3D (AVATAR) numa janela overlay arrastável por
        cima do vídeo (ou lado a lado), com cantos rápidos, tamanhos P/M/G,
        opacidade, ajuste de sincronia (±0,5 s), velocidade e ecrã inteiro real.
     4. Permite testar com 1 clique através de uma cena de cinema de exemplo
        gerada localmente, ou usar o microfone (AO_VIVO) por cima de filmes
        sem legendas, com exportação de .txt (glosas) e .srt (legendas).
   ============================================================================ */
(function (global) {
  'use strict';

  const VIDEO_EXT = ['mp4', 'm4v', 'mov', 'webm', 'ogv', 'ogg', 'mkv', 'avi'];
  const SUB_EXT = ['srt', 'vtt', 'ass', 'ssa'];
  const MAX_FALAS = 1200;

  const DEMO_CENAS = [
    {
      ini: 0.4, fim: 4.4,
      texto: 'Bom dia! Onde fica a escola?',
      corA: '#12386E', corB: '#1F5FA8', cena: 'Manhã na cidade · Luanda'
    },
    {
      ini: 4.6, fim: 8.6,
      texto: 'A minha mãe trabalha no hospital.',
      corA: '#134957', corB: '#1B7B7E', cena: 'Caminho de casa · Família'
    },
    {
      ini: 8.8, fim: 13.0,
      texto: 'Amanhã eu vou estudar com a minha família.',
      corA: '#1F3A70', corB: '#3863B8', cena: 'Plano para amanhã'
    },
    {
      ini: 13.2, fim: 17.2,
      texto: 'Eu quero água e pão, por favor.',
      corA: '#4A2B5E', corB: '#7B4696', cena: 'Mesa do almoço'
    },
    {
      ini: 17.4, fim: 21.4,
      texto: 'A casa é grande e bonita.',
      corA: '#15473E', corB: '#1F7A68', cena: 'Chegada a casa'
    },
    {
      ini: 21.6, fim: 25.8,
      texto: 'Muito bem, obrigado! Até amanhã.',
      corA: '#102C5C', corB: '#1C4F9C', cena: 'Despedida'
    },
  ];
  const DEMO_DURACAO = 26.2;

  const ST = {
    ativo: false,
    video: null,
    legenda: null,
    videoNome: '',
    legendaNome: '',
    url: '',
    cues: [],
    atual: -1,
    filtro: '',
    offset: 0,
    velOv: 1,
    oculto: false,
    pos: 'br',      /* br | bl | tr | tl | lado */
    tam: 'm',       /* p | m | g */
    opac: 94,       /* 60..100 */
    mostrarCC: true,
    dragX: null,
    dragY: null,
    /* reprodução da fala activa no avatar */
    beats: [],
    passos: [],
    poses: null,
    inicio: [],
    total: 0,
    cueSig: '',
    svgBeats: [],
    svgIdx: 0,
    svgT: 0,
    raf: 0,
    lastTs: 0,
    /* modo demo (canvas local sem ficheiro externo) */
    demo: false,
    demoPlay: false,
    demoT: 0,
    demoVel: 1,
    /* modo microfone sobre filme sem legendas */
    micAtivo: false,
    /* limpeza de listeners */
    limparTrack: null,
    statusMsg: '',
    statusErro: false,
  };

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
  const extDe = (nome) => (String(nome || '').match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();

  function bridge() { return global.AGATHA_BRIDGE || {}; }

  function carregarPrefs() {
    const a = bridge().getA11y ? bridge().getA11y() : null;
    if (!a) return;
    if (['br', 'bl', 'tr', 'tl', 'lado'].includes(a.vidPos)) ST.pos = a.vidPos;
    if (['p', 'm', 'g'].includes(a.vidTam)) ST.tam = a.vidTam;
    if (Number(a.vidOpac) >= 60 && Number(a.vidOpac) <= 100) ST.opac = Number(a.vidOpac);
    if (typeof a.vidCc === 'boolean') ST.mostrarCC = a.vidCc;
  }

  function guardarPrefs() {
    const b = bridge();
    const a = b.getA11y ? b.getA11y() : null;
    if (!a || !b.salvarA11y) return;
    a.vidPos = ST.pos;
    a.vidTam = ST.tam;
    a.vidOpac = ST.opac;
    a.vidCc = ST.mostrarCC;
    b.salvarA11y();
  }

  function fmtTempo(s) {
    const t = Math.max(0, Number(s) || 0);
    const m = Math.floor(t / 60);
    const seg = Math.floor(t % 60);
    return m + ':' + String(seg).padStart(2, '0');
  }

  function fmtSrt(s) {
    const t = Math.max(0, Number(s) || 0);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const seg = Math.floor(t % 60);
    const ms = Math.round((t - Math.floor(t)) * 1000);
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' +
      String(seg).padStart(2, '0') + ',' + String(Math.min(999, ms)).padStart(3, '0');
  }

  function fmtTamanho(n) {
    if (!n) return '';
    if (n >= 1073741824) return (n / 1073741824).toFixed(1).replace('.', ',') + ' GB';
    return Math.max(1, Math.round(n / 1048576)) + ' MB';
  }

  function setStatus(msg, erro) {
    ST.statusMsg = msg || '';
    ST.statusErro = !!erro;
    const el = $('#vid-estado');
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || '';
    el.classList.toggle('erro', !!erro);
  }

  function baixar(nome, conteudo, tipo) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ---------------- Parser de legendas (.srt, .vtt, .ass, .ssa) ---------------- */
  function parseHora(t) {
    const m = String(t || '').trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/);
    if (!m) return null;
    const h = m[1] ? Number(m[1]) : 0;
    const ms = Number(String(m[4]).padEnd(3, '0').slice(0, 3));
    return h * 3600 + Number(m[2]) * 60 + Number(m[3]) + ms / 1000;
  }

  function limparLinha(linha) {
    return String(linha || '')
      .replace(/<[^>]*>/g, '')
      .replace(/\{[^}]*\}/g, '')
      .replace(/^\s*[-•]\s?/, '')
      .trim();
  }

  function parseAss(texto) {
    let formato = ['Layer', 'Start', 'End', 'Style', 'Name', 'MarginL', 'MarginR', 'MarginV', 'Effect', 'Text'];
    const cues = [];
    let emEventos = false;
    texto.split('\n').forEach((linha) => {
      const t = linha.trim();
      if (!t) return;
      if (t.charAt(0) === '[') { emEventos = /^\[events\]/i.test(t); return; }
      if (!emEventos) return;
      if (/^format\s*:/i.test(t)) {
        formato = t.slice(t.indexOf(':') + 1).split(',').map(x => x.trim());
        return;
      }
      const m = t.match(/^dialogue\s*:\s*(.+)$/i);
      if (!m) return;
      const campos = m[1].split(',');
      const iIni = formato.findIndex(x => /^start$/i.test(x));
      const iFim = formato.findIndex(x => /^end$/i.test(x));
      const iTxt = formato.findIndex(x => /^text$/i.test(x));
      if (iIni < 0 || iFim < 0 || iTxt < 0 || campos.length <= Math.max(iIni, iFim, iTxt)) return;
      const ini = parseHora(campos[iIni]);
      const fim = parseHora(campos[iFim]);
      if (ini == null || fim == null) return;
      const corpo = limparLinha(campos.slice(iTxt).join(',').replace(/\\[Nnh]/g, ' '));
      if (!corpo) return;
      cues.push({ ini, fim: Math.max(fim, ini + 0.3), texto: corpo });
    });
    return cues.sort((a, b) => a.ini - b.ini);
  }

  function parseLegendas(bruto) {
    const texto = String(bruto || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (/^\s*\[(script info|events)\]/im.test(texto) || /^\s*dialogue\s*:/im.test(texto)) {
      return parseAss(texto);
    }
    const cues = [];
    texto.split(/\n{2,}/).forEach((bloco) => {
      const linhas = bloco.split('\n').map(l => l.trim()).filter(Boolean);
      if (!linhas.length || /^(NOTE|STYLE|WEBVTT)/i.test(linhas[0])) return;
      const i = linhas.findIndex(l => l.includes('-->'));
      if (i < 0) return;
      const partes = linhas[i].split('-->');
      const ini = parseHora(partes[0]);
      const fim = parseHora(partes[1]);
      if (ini == null || fim == null) return;
      const corpo = linhas.slice(i + 1).map(limparLinha).filter(Boolean).join(' ');
      if (!corpo) return;
      cues.push({ ini, fim: Math.max(fim, ini + 0.3), texto: corpo });
    });
    return cues.sort((a, b) => a.ini - b.ini);
  }

  function descodificarTexto(buffer) {
    const bytes = new Uint8Array(buffer || new ArrayBuffer(0));
    const utf8 = new TextDecoder('utf-8').decode(bytes);
    if (utf8.indexOf('\uFFFD') < 0) return utf8;
    try { return new TextDecoder('windows-1252').decode(bytes); } catch (e) { return utf8; }
  }

  /* ---------------- Leitor de legendas embutidas MP4/MOV (ISO-BMFF tx3g) ---------------- */
  async function lerCabecaBox(f, pos) {
    if (pos + 8 > f.size) return null;
    const dv = new DataView(await f.slice(pos, Math.min(pos + 16, f.size)).arrayBuffer());
    let tam = dv.getUint32(0), cab = 8;
    const tipo = String.fromCharCode(dv.getUint8(4), dv.getUint8(5), dv.getUint8(6), dv.getUint8(7));
    if (tam === 1) {
      if (dv.byteLength < 16) return null;
      tam = Number(dv.getBigUint64(8)); cab = 16;
    } else if (tam === 0) tam = f.size - pos;
    if (!tam || tam < cab) return null;
    return { tipo, ini: pos + cab, fim: Math.min(pos + tam, f.size) };
  }

  function percorrerCaixas(dv, ini, fim, visita) {
    let p = ini;
    while (p + 8 <= fim) {
      let tam = dv.getUint32(p), cab = 8;
      const tipo = String.fromCharCode(dv.getUint8(p + 4), dv.getUint8(p + 5), dv.getUint8(p + 6), dv.getUint8(p + 7));
      if (tam === 1) {
        if (p + 16 > fim) break;
        tam = Number(dv.getBigUint64(p + 8)); cab = 16;
      } else if (tam === 0) tam = fim - p;
      if (tam < cab || p + tam > fim) break;
      if (visita(tipo, p + cab, p + tam) === false) break;
      p += tam;
    }
  }

  function lerStts(dv, ini, fim) {
    const n = dv.getUint32(ini + 4), out = [];
    for (let i = 0; i < n; i++) {
      const p = ini + 8 + i * 8;
      if (p + 8 > fim) break;
      out.push({ n: dv.getUint32(p), delta: dv.getUint32(p + 4) });
    }
    return out;
  }

  function lerStsz(dv, ini, fim) {
    const fixo = dv.getUint32(ini + 4), n = dv.getUint32(ini + 8), out = [];
    for (let i = 0; i < n; i++) {
      if (fixo) { out.push(fixo); continue; }
      const p = ini + 12 + i * 4;
      if (p + 4 > fim) break;
      out.push(dv.getUint32(p));
    }
    return out;
  }

  function lerStsc(dv, ini, fim) {
    const n = dv.getUint32(ini + 4), out = [];
    for (let i = 0; i < n; i++) {
      const p = ini + 8 + i * 12;
      if (p + 12 > fim) break;
      out.push({ chunk: dv.getUint32(p), samples: dv.getUint32(p + 4) });
    }
    return out;
  }

  function lerStco(dv, ini, fim, largo) {
    const n = dv.getUint32(ini + 4), passo = largo ? 8 : 4, out = [];
    for (let i = 0; i < n; i++) {
      const p = ini + 8 + i * passo;
      if (p + passo > fim) break;
      out.push(largo ? Number(dv.getBigUint64(p)) : dv.getUint32(p));
    }
    return out;
  }

  function lerTextoAmostra(b) {
    if (!b || b.length < 2) return '';
    const n = (b[0] << 8) | b[1];
    if (!n || n + 2 > b.length) return '';
    try {
      return new TextDecoder('utf-8').decode(b.subarray(2, 2 + n))
        .replace(/\{\\[^}]*\}/g, ' ').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
    } catch (e) { return ''; }
  }

  async function extrairCuesTx3g(f, tab) {
    const { timescale, stts, stsz, stsc, stco } = tab;
    if (!timescale || !stsz.length || !stsc.length || !stco.length) return [];
    const dur = [];
    stts.forEach(e => { for (let i = 0; i < e.n && dur.length < stsz.length; i++) dur.push(e.delta); });
    while (dur.length < stsz.length) dur.push(dur.length ? dur[dur.length - 1] : 0);
    const amostras = [];
    let s = 0;
    for (let r = 0; r < stsc.length; r++) {
      const iniChunk = stsc[r].chunk - 1;
      const fimChunk = r + 1 < stsc.length ? stsc[r + 1].chunk - 1 : stco.length;
      for (let c = iniChunk; c < fimChunk; c++) {
        let off = stco[c];
        if (off == null) break;
        for (let k = 0; k < stsc[r].samples && s < stsz.length; k++, s++) {
          amostras.push({ off, tam: stsz[s] });
          off += stsz[s];
        }
      }
    }
    if (!amostras.length) return [];
    const janelas = [];
    amostras.forEach((a) => {
      if (!a.tam) return;
      const ult = janelas[janelas.length - 1];
      if (ult && a.off >= ult.ini && a.off + a.tam <= ult.fim) return;
      if (ult && a.off >= ult.fim && a.off - ult.fim < 262144) ult.fim = a.off + a.tam;
      else janelas.push({ ini: a.off, fim: a.off + a.tam });
    });
    const buffers = [];
    for (const j of janelas) {
      if (j.ini >= f.size) continue;
      buffers.push({ ini: j.ini, buf: new Uint8Array(await f.slice(j.ini, Math.min(j.fim, f.size)).arrayBuffer()) });
    }
    const ler = (off, tam) => {
      for (const x of buffers) {
        if (off >= x.ini && off + tam <= x.ini + x.buf.length) return x.buf.subarray(off - x.ini, off - x.ini + tam);
      }
      return null;
    };
    const cues = [];
    let t = 0;
    amostras.forEach((a, i) => {
      const seg = dur[i] / timescale;
      if (a.tam) {
        const b = ler(a.off, a.tam);
        const texto = b ? lerTextoAmostra(b) : '';
        if (texto) cues.push({ ini: t, fim: t + Math.max(seg, 0.35), texto });
      }
      t += seg;
    });
    return cues;
  }

  const CODECS = {
    avc1: 'H.264', avc3: 'H.264', hvc1: 'HEVC', hev1: 'HEVC', mp4v: 'MPEG-4', vp09: 'VP9', av01: 'AV1',
    mp4a: 'AAC', opus: 'Opus', 'ac-3': 'AC-3', 'ec-3': 'E-AC-3', tx3g: '3GPP', text: 'QuickTime',
    wvtt: 'WebVTT', c608: 'CEA-608', c708: 'CEA-708', stpp: 'TTML',
  };
  const HANDLERS_SUB = ['sbtl', 'subt', 'text', 'clcp', 'subp'];

  async function inspecionarPistas(f) {
    const ext = extDe(f.name);
    if (ext === 'webm' || ext === 'ogv' || ext === 'ogg') return { tipo: 'aberto', pistas: [] };
    if (ext !== 'mp4' && ext !== 'm4v' && ext !== 'mov') return { tipo: 'outro', pistas: [] };
    let pos = 0, moov = null;
    for (let i = 0; i < 128 && pos + 8 <= f.size; i++) {
      const c = await lerCabecaBox(f, pos);
      if (!c) break;
      if (c.tipo === 'moov') { moov = c; break; }
      if (c.fim <= pos) break;
      pos = c.fim;
    }
    if (!moov || (moov.fim - moov.ini > 24 * 1048576)) return { tipo: 'mp4', pistas: [] };
    const dv = new DataView(await f.slice(moov.ini, moov.fim).arrayBuffer());
    const pistas = [], porExtrair = [];
    percorrerCaixas(dv, 0, dv.byteLength, (tipo, ini, fim) => {
      if (tipo !== 'trak') return;
      let hdlr = '', formato = '', timescale = 0;
      const tab = { stts: [], stsz: [], stsc: [], stco: [] };
      percorrerCaixas(dv, ini, fim, (t2, i2, f2) => {
        if (t2 !== 'mdia') return;
        percorrerCaixas(dv, i2, f2, (t3, i3, f3) => {
          if (t3 === 'hdlr' && i3 + 12 <= f3) {
            hdlr = String.fromCharCode(dv.getUint8(i3 + 8), dv.getUint8(i3 + 9), dv.getUint8(i3 + 10), dv.getUint8(i3 + 11));
          }
          if (t3 === 'mdhd' && i3 + 16 <= f3) {
            timescale = dv.getUint8(i3) === 1
              ? (i3 + 24 <= f3 ? dv.getUint32(i3 + 20) : 0)
              : dv.getUint32(i3 + 12);
          }
          if (t3 !== 'minf') return;
          percorrerCaixas(dv, i3, f3, (t4, i4, f4) => {
            if (t4 !== 'stbl') return;
            percorrerCaixas(dv, i4, f4, (t5, i5, f5) => {
              if (t5 === 'stsd' && i5 + 16 <= f5) {
                formato = String.fromCharCode(dv.getUint8(i5 + 12), dv.getUint8(i5 + 13), dv.getUint8(i5 + 14), dv.getUint8(i5 + 15));
              } else if (t5 === 'stts') tab.stts = lerStts(dv, i5, f5);
              else if (t5 === 'stsz') tab.stsz = lerStsz(dv, i5, f5);
              else if (t5 === 'stsc') tab.stsc = lerStsc(dv, i5, f5);
              else if (t5 === 'stco') tab.stco = lerStco(dv, i5, f5, false);
              else if (t5 === 'co64') tab.stco = lerStco(dv, i5, f5, true);
            });
          });
        });
      });
      if (!hdlr && !formato) return;
      const legenda = HANDLERS_SUB.includes(hdlr) || ['tx3g', 'wvtt', 'c608', 'c708', 'stpp'].includes(formato);
      const nome = hdlr === 'vide' ? 'imagem' : hdlr === 'soun' ? 'som' : legenda ? 'legendas' : (hdlr || 'faixa');
      const pista = { tipo: nome, legenda, codec: CODECS[formato] || formato || '' };
      pistas.push(pista);
      if (legenda) porExtrair.push({ pista, tab: Object.assign({ timescale }, tab) });
    });
    for (const x of porExtrair) {
      if (x.pista.codec !== '3GPP') continue;
      try { x.pista.cues = await extrairCuesTx3g(f, x.tab); } catch (e) { x.pista.cues = []; }
      if (!x.pista.cues.length) delete x.pista.cues;
    }
    return { tipo: 'mp4', pistas };
  }

  /* ---------------- Emparelhamento filme + legenda ---------------- */
  const baseNome = (nome) => String(nome || '').replace(/\.[^.]+$/, '').toLowerCase()
    .replace(/[._+\-\[\]()]+/g, ' ')
    .replace(/\b(pt|ptbr|por|portugues|português|en|eng|english|es|spa|spanish|fr|fre|french|de|ger|german|it|ita|forced|sdh|cc|hoh|full|legendas?|legenda|subs?|subtitles?|caption|captions|dublado|dual|480p|720p|1080p|2160p|4k|x264|x265|h264|h265|webrip|webdl|bluray|brrip|hdrip|dvdrip|aac|ac3)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();

  const idiomaNome = (nome) => {
    const n = String(nome || '').toLowerCase();
    if (/(^|[^a-z])(pt[-_. ]?pt|ptbr|pt[-_. ]?br|por|portugu)/.test(n)) return 'pt';
    if (/(^|[^a-z])(en|eng|english)(?![a-z])/.test(n)) return 'en';
    if (/(^|[^a-z])(es|spa|spanish)(?![a-z])/.test(n)) return 'es';
    return '';
  };

  function pontuarLegenda(sub, video) {
    const bs = baseNome(sub.name), bv = video ? baseNome(video.name) : '';
    let p = 0;
    if (bv && bs && bs === bv) p += 100;
    else if (bv && bs && (bs.includes(bv) || bv.includes(bs))) p += 40;
    const id = idiomaNome(sub.name);
    if (id === 'pt') p += 25;
    else if (id) p += 5;
    if (/forced/i.test(sub.name)) p -= 25;
    return p;
  }

  /* ---------------- Motor de animação do overlay 3D ---------------- */
  function tempoAtual() {
    if (ST.demo) return ST.demoT;
    const v = $('#vid-player');
    return v ? (Number(v.currentTime) || 0) : 0;
  }

  function duracaoAtual() {
    if (ST.demo) return DEMO_DURACAO;
    const v = $('#vid-player');
    return v && Number.isFinite(v.duration) ? v.duration : 0;
  }

  function estaTocando() {
    if (ST.demo) return ST.demoPlay;
    const v = $('#vid-player');
    return !!(v && !v.paused && !v.ended);
  }

  function procurarCue(seg) {
    const t = seg - ST.offset;
    for (let i = 0; i < ST.cues.length; i++) {
      if (t >= ST.cues[i].ini && t <= ST.cues[i].fim) return i;
    }
    return -1;
  }

  function prepararCueNoOverlay(cue) {
    const b = bridge();
    if (!cue || !b.analisarEmBeats) {
      ST.beats = []; ST.passos = []; ST.poses = null; ST.inicio = []; ST.total = 0;
      ST.svgBeats = [];
      if (global.AVATAR && global.AVATAR.pronto) global.AVATAR.pousar();
      pintarOverlayUI(-1);
      return;
    }
    const res = b.analisarEmBeats(cue.texto);
    const beats = res && res.beats ? res.beats : [];
    const janelaMs = Math.max(450, (cue.fim - cue.ini) * 1000);
    const somaBase = beats.reduce((n, x) => n + (x.dur || 600), 0) || 1;
    const fator = Math.min(1.45, Math.max(0.32, (janelaMs * 0.92) / somaBase));
    ST.beats = beats.map(x => Object.assign({}, x, { dur: Math.max(110, Math.round((x.dur || 600) * fator)) }));
    ST.svgBeats = ST.beats;
    ST.svgIdx = 0;
    ST.svgT = 0;

    if (global.AVATAR && global.AVATAR.pronto && global.SINAL3D && ST.beats.length) {
      ST.passos = global.SINAL3D.sequencia(ST.beats);
      ST.inicio = [];
      let acc = 0;
      ST.passos.forEach((p) => {
        if (ST.inicio[p.beat] === undefined) ST.inicio[p.beat] = acc;
        acc += p.dur;
      });
      ST.total = acc;
      ST.poses = ST.passos.length ? global.AVATAR.prepararPoses(ST.passos) : [];
    } else {
      ST.passos = []; ST.poses = null; ST.inicio = []; ST.total = 0;
    }
    pintarOverlayUI(0);
  }

  function repousoCena() {
    const f = global.formaMisturar && global.FORMAS_MAO
      ? global.formaMisturar(global.FORMAS_MAO.curva, global.FORMAS_MAO.abre, 0.45)
      : 'abre';
    const d = { forma: f, pos: [-1.04, 0.96, 0.30], rot: [6, 180, 186] };
    const e = { forma: f, pos: [1.04, 0.96, 0.30], rot: [0, -180, -186] };
    return { dir: d, esq: e };
  }

  function desenharFallbackSvg(beatIdx) {
    const palco = $('#vid-ov-palco');
    if (!palco || (global.AVATAR && global.AVATAR.pronto)) return;
    if (!global.maoCena) return;
    const b = ST.svgBeats[beatIdx];
    if (!b || !b.rotulo) {
      palco.innerHTML = global.maoCena(repousoCena(), 'Sinalizador em repouso');
      return;
    }
    const a = { forma: b.forma, pos: b.pos0, rot: b.rot0 };
    const e = { forma: b.forma, pos: [-b.pos0[0], b.pos0[1], b.pos0[2]], rot: [b.rot0[0], -b.rot0[1], -b.rot0[2]] };
    const rep = repousoCena();
    const cena = b.duas ? { dir: a, esq: e } : { dir: a, esq: rep.esq };
    palco.innerHTML = global.maoCena(cena, 'Sinal ' + b.rotulo);
  }

  function desenharFrameOverlay(cue, seg) {
    if (!cue) {
      if (global.AVATAR && global.AVATAR.pronto) global.AVATAR.pousar();
      desenharFallbackSvg(-1);
      return;
    }
    const dec = Math.max(0, (seg - ST.offset) - cue.ini) * 1000 * ST.velOv;
    if (global.AVATAR && global.AVATAR.pronto && ST.poses && ST.poses.length && ST.total > 0) {
      const t = Math.min(ST.total - 1, dec);
      let acc = 0, idx = ST.passos.length - 1;
      for (let i = 0; i < ST.passos.length; i++) {
        if (t < acc + ST.passos[i].dur) { idx = i; break; }
        acc += ST.passos[i].dur;
      }
      global.AVATAR.mostrar(ST.poses, t);
      const beatIdx = ST.passos[idx].beat;
      marcarChipAtivo(beatIdx);
    } else if (ST.svgBeats.length) {
      let acc = 0, beatIdx = ST.svgBeats.length - 1;
      for (let i = 0; i < ST.svgBeats.length; i++) {
        if (dec < acc + ST.svgBeats[i].dur) { beatIdx = i; break; }
        acc += ST.svgBeats[i].dur;
      }
      desenharFallbackSvg(beatIdx);
      marcarChipAtivo(beatIdx);
    }
  }

  function marcarChipAtivo(beatIdx) {
    const box = $('#vid-cc-chips');
    if (!box) return;
    $$('.vid-cc-chip', box).forEach((el) => {
      el.classList.toggle('on', Number(el.dataset.beat) === beatIdx);
    });
  }

  function pintarOverlayUI(beatAtivo) {
    const cc = $('#vid-cc');
    const ccTxt = $('#vid-cc-txt');
    const ccChips = $('#vid-cc-chips');
    const ovPalavra = $('#vid-ov-palavra');
    const cue = ST.atual >= 0 ? ST.cues[ST.atual] : null;
    if (cc) cc.hidden = !ST.mostrarCC || (!cue && !ST.cues.length);
    if (ccTxt) ccTxt.textContent = cue ? cue.texto : (ST.cues.length ? 'A aguardar próxima fala…' : '');
    if (ccChips) {
      const chips = [];
      let ultimoGrupo = '';
      ST.beats.forEach((b, i) => {
        if (!b.rotulo) return;
        const label = b.grupo || b.rotulo;
        if (b.tipo === 'letra') {
          if (label === ultimoGrupo) return;
          ultimoGrupo = label;
        } else {
          ultimoGrupo = '';
        }
        chips.push('<span class="vid-cc-chip' + (b.tipo === 'letra' ? ' letra' : '') + (i === beatAtivo ? ' on' : '') +
          '" data-beat="' + i + '">' + esc(label.toUpperCase()) + '</span>');
      });
      ccChips.innerHTML = chips.join('');
    }
    if (ovPalavra) {
      const b = beatAtivo >= 0 ? ST.beats[beatAtivo] : null;
      ovPalavra.textContent = b && b.rotulo ? b.rotulo : (cue ? 'A sinalizar' : 'Em repouso');
    }
  }

  /* ---------------- Cena de demonstração embutida (Canvas) ---------------- */
  function desenharCanvasDemo(seg) {
    const c = $('#vid-demo-canvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width, h = c.height;
    const cena = DEMO_CENAS.find(x => seg >= x.ini && seg <= x.fim) || DEMO_CENAS[0];
    const grd = ctx.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, cena.corA);
    grd.addColorStop(1, cena.corB);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);

    /* ondas suaves de filme animado */
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const baseY = h * (0.58 + i * 0.11);
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        const y = baseY + Math.sin(x * 0.008 + seg * (1.2 + i * 0.4) + i) * 18;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,' + (0.05 + i * 0.03) + ')';
      ctx.fill();
    }
    ctx.restore();

    /* selo discreto da cena no topo esquerdo */
    ctx.fillStyle = 'rgba(7,17,35,0.55)';
    ctx.fillRect(24, 22, 340, 34);
    ctx.fillStyle = '#E8F0FB';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText('DEMO VIVA SURDO · ' + cena.cena.toUpperCase(), 38, 44);

    /* barra de progresso da cena no topo */
    const pct = Math.max(0, Math.min(1, seg / DEMO_DURACAO));
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(24, 64, 340, 4);
    ctx.fillStyle = '#4FC7FF';
    ctx.fillRect(24, 64, 340 * pct, 4);

    const prog = $('#vid-demo-prog');
    if (prog) prog.value = String(Math.round(pct * 1000));
    const tempo = $('#vid-demo-tempo');
    if (tempo) tempo.textContent = fmtTempo(seg) + ' / ' + fmtTempo(DEMO_DURACAO);
  }

  function loopPrincipal(ts) {
    if (!ST.ativo) { ST.raf = 0; return; }
    const dt = ST.lastTs ? Math.min(0.08, (ts - ST.lastTs) / 1000) : 0.016;
    ST.lastTs = ts;

    if (ST.demo && ST.demoPlay) {
      ST.demoT += dt * ST.demoVel;
      if (ST.demoT >= DEMO_DURACAO) {
        ST.demoT = DEMO_DURACAO;
        ST.demoPlay = false;
        const bt = $('#vid-demo-play');
        if (bt) bt.textContent = '▶ Reproduzir';
      }
      desenharCanvasDemo(ST.demoT);
    }

    if (ST.cues.length) {
      const seg = tempoAtual();
      const idx = procurarCue(seg);
      if (idx !== ST.atual) {
        ST.atual = idx;
        const cue = idx >= 0 ? ST.cues[idx] : null;
        const sig = cue ? (idx + ':' + cue.texto) : '';
        if (sig !== ST.cueSig) {
          ST.cueSig = sig;
          prepararCueNoOverlay(cue);
          pintarListaFalas();
        }
      }
      const cue = ST.atual >= 0 ? ST.cues[ST.atual] : null;
      if (cue && (estaTocando() || ST.demoPlay)) {
        desenharFrameOverlay(cue, seg);
      } else if (cue && !estaTocando()) {
        desenharFrameOverlay(cue, seg);
      }
    }

    ST.raf = requestAnimationFrame(loopPrincipal);
  }

  function iniciarLoop() {
    if (!ST.raf) {
      ST.lastTs = 0;
      ST.raf = requestAnimationFrame(loopPrincipal);
    }
  }

  /* ---------------- Lista de falas ---------------- */
  function pintarListaFalas() {
    const lista = $('#vid-cues');
    const conta = $('#vid-contas');
    const expTxt = $('#vid-exportar');
    const expSrt = $('#vid-exportar-srt');
    const prev = $('#vid-prev');
    const next = $('#vid-next');
    if (!lista) return;

    if (expTxt) expTxt.disabled = !ST.cues.length;
    if (expSrt) expSrt.disabled = !ST.cues.length;
    if (prev) prev.disabled = !ST.cues.length;
    if (next) next.disabled = !ST.cues.length;

    if (!ST.cues.length) {
      lista.innerHTML = '<li class="vid-vazio">Ainda sem legendas. Escolhe um filme com legendas (.srt/.vtt/.ass), carrega um MP4 com faixa de texto ou experimenta o filme de exemplo.</li>';
      if (conta) conta.textContent = '0 falas';
      return;
    }

    const q = ST.filtro.trim().toLowerCase();
    const filtradas = ST.cues.map((c, i) => ({ c, i }))
      .filter(x => !q || x.c.texto.toLowerCase().includes(q));

    if (conta) {
      conta.textContent = q
        ? filtradas.length + ' de ' + ST.cues.length + ' falas'
        : ST.cues.length + ' falas';
    }

    if (!filtradas.length) {
      lista.innerHTML = '<li class="vid-vazio">Nenhuma fala corresponde à pesquisa.</li>';
      return;
    }

    let janela = filtradas;
    if (!q && filtradas.length > 60) {
      const a = Math.max(0, (ST.atual < 0 ? 0 : ST.atual) - 6);
      janela = filtradas.slice(a, a + 60);
    } else if (filtradas.length > 80) {
      janela = filtradas.slice(0, 80);
    }

    lista.innerHTML = janela.map(({ c, i }) =>
      '<li><button type="button" class="vid-cue' + (i === ST.atual ? ' on' : '') +
      '" data-fala="' + i + '"' + (i === ST.atual ? ' aria-current="true"' : '') + '>' +
      '<span class="vid-cue-t">' + esc(fmtTempo(c.ini)) + '</span>' +
      '<span class="vid-cue-x">' + esc(c.texto) + '</span></button></li>'
    ).join('') + (janela.length < filtradas.length
      ? '<li class="vid-vazio">…a mostrar ' + janela.length + ' de ' + filtradas.length + ' falas.</li>' : '');
  }

  function irParaFala(i) {
    if (!ST.cues.length) return;
    const idx = Math.max(0, Math.min(ST.cues.length - 1, i));
    const cue = ST.cues[idx];
    ST.atual = idx;
    ST.cueSig = idx + ':' + cue.texto;
    if (ST.demo) {
      ST.demoT = cue.ini + 0.05;
      desenharCanvasDemo(ST.demoT);
    } else {
      const v = $('#vid-player');
      if (v && v.src) {
        try { v.currentTime = Math.max(0, cue.ini + ST.offset + 0.03); } catch (e) { /* sem metadados */ }
      }
    }
    prepararCueNoOverlay(cue);
    desenharFrameOverlay(cue, tempoAtual());
    pintarListaFalas();
  }

  /* ---------------- Carregamento de ficheiros ---------------- */
  function lerTextTracks(video) {
    const trilhas = video && video.textTracks;
    if (!trilhas || !trilhas.length) return;
    let usada = null;
    for (let i = 0; i < trilhas.length; i++) {
      if (/subtitles|captions/i.test(trilhas[i].kind)) { usada = trilhas[i]; break; }
    }
    if (!usada) return;
    usada.mode = 'hidden';
    const ler = () => {
      if (ST.cues.length) return;
      const cues = usada.cues;
      if (!cues || !cues.length) return;
      ST.cues = Array.from(cues).slice(0, MAX_FALAS)
        .map(c => ({ ini: c.startTime, fim: c.endTime, texto: String(c.text || '').replace(/\s+/g, ' ').trim() }))
        .filter(c => c.texto);
      if (ST.cues.length) {
        ST.atual = -1;
        ST.cueSig = '';
        setStatus('Legendas lidas da faixa do leitor: ' + ST.cues.length + ' falas.');
        pintarListaFalas();
        irParaFala(0);
      }
    };
    usada.addEventListener('cuechange', ler);
    const t = setTimeout(ler, 650);
    ST.limparTrack = () => {
      clearTimeout(t);
      try { usada.removeEventListener('cuechange', ler); usada.mode = 'disabled'; } catch (e) { /* ok */ }
    };
  }

  async function abrirFicheiros(lista) {
    const ficheiros = Array.from(lista || []);
    if (!ficheiros.length) return;
    const video = ficheiros.find(f => VIDEO_EXT.includes(extDe(f.name))) || null;
    const legendas = ficheiros.filter(f => SUB_EXT.includes(extDe(f.name)));
    if (!video && !legendas.length) {
      setStatus('Escolhe um vídeo (MP4, MOV, WebM, MKV) ou legendas (.srt, .vtt, .ass, .ssa).', true);
      return;
    }
    const melhorLeg = legendas.length
      ? legendas.slice().sort((a, b) => pontuarLegenda(b, video || ST.video) - pontuarLegenda(a, video || ST.video))[0]
      : null;

    if (!video && melhorLeg && ST.video) {
      await carregarLegendaSozinha(melhorLeg);
      return;
    }
    await carregarFilme(video, melhorLeg);
  }

  async function carregarLegendaSozinha(legenda) {
    setStatus('A carregar legendas…');
    ST.legenda = legenda;
    ST.legendaNome = legenda.name;
    let cues = [];
    try { cues = parseLegendas(descodificarTexto(await legenda.arrayBuffer())); } catch (e) { cues = []; }
    if (!cues.length) {
      setStatus('O ficheiro de legendas não tem falas com tempo legíveis.', true);
      return;
    }
    ST.cues = cues.slice(0, MAX_FALAS);
    ST.atual = -1;
    ST.cueSig = '';
    setStatus('Legendas carregadas (' + legenda.name + '): ' + ST.cues.length + ' falas.');
    pintarListaFalas();
    irParaFala(0);
  }

  async function carregarFilme(video, legenda) {
    pararDemo();
    if (ST.limparTrack) { ST.limparTrack(); ST.limparTrack = null; }
    if (ST.url) { try { URL.revokeObjectURL(ST.url); } catch (e) { /* ok */ } ST.url = ''; }
    ST.cues = [];
    ST.atual = -1;
    ST.cueSig = '';
    ST.video = video;
    ST.legenda = legenda;
    ST.videoNome = video ? video.name : '';
    ST.legendaNome = legenda ? legenda.name : '';

    const drop = $('#vid-dropzone');
    const palco = $('#vid-cinema-palco');
    const player = $('#vid-player');
    const demoBox = $('#vid-demo-box');
    const nome = $('#vid-nome');
    const limparBtn = $('#vid-limpar');

    if (drop) drop.hidden = true;
    if (palco) palco.hidden = false;
    if (demoBox) demoBox.hidden = true;
    if (limparBtn) limparBtn.hidden = false;
    if (nome) {
      nome.textContent = video
        ? video.name + ' · ' + fmtTamanho(video.size)
        : (legenda ? 'Só legendas · ' + legenda.name : 'Sem vídeo');
    }

    if (video && player) {
      ST.url = URL.createObjectURL(video);
      player.src = ST.url;
      player.hidden = false;
      player.load();
    } else if (player) {
      player.hidden = true;
      player.removeAttribute('src');
    }

    setStatus('A analisar vídeo e legendas…');
    await montarAvatarNoOverlay();

    let cues = [];
    if (legenda) {
      try { cues = parseLegendas(descodificarTexto(await legenda.arrayBuffer())); } catch (e) { cues = []; }
      if (!cues.length) setStatus('O ficheiro de legendas não tem falas com tempo legíveis.', true);
    }

    if (video && !cues.length) {
      try {
        const info = await inspecionarPistas(video);
        const leg = info.pistas.filter(p => p.legenda);
        const emb = leg.find(p => p.cues && p.cues.length);
        if (emb) {
          cues = emb.cues;
          setStatus('Legendas lidas de dentro do filme (' + emb.codec + '): ' + cues.length + ' falas.');
        } else if (leg.length) {
          setStatus('O filme tem faixa de legendas (' + leg.map(p => p.codec).join(', ') + '), mas precisa de um ficheiro .srt/.vtt ao lado.');
        } else if (info.tipo === 'mp4') {
          setStatus('Este MP4/MOV não traz faixa de legendas. Podes adicionar um .srt/.vtt/.ass ou usar o microfone.');
        }
      } catch (e) {
        setStatus('Não foi possível inspeccionar as faixas do vídeo. Adiciona um ficheiro .srt/.vtt.', true);
      }
    }

    if (video && player && !cues.length) lerTextTracks(player);

    ST.cues = cues.slice(0, MAX_FALAS);
    if (ST.cues.length) {
      if (legenda) {
        setStatus('Legendas prontas (' + legenda.name + '): ' + ST.cues.length + ' falas. Carrega em Reproduzir no vídeo.');
      }
      pintarListaFalas();
      irParaFala(0);
    } else {
      if (!ST.statusMsg) {
        setStatus('Sem legendas detectadas. Adiciona um .srt/.vtt/.ass ou liga o microfone para ouvir o som.');
      }
      pintarListaFalas();
      prepararCueNoOverlay(null);
    }
    iniciarLoop();
  }

  async function iniciarDemo() {
    pararMic();
    if (ST.limparTrack) { ST.limparTrack(); ST.limparTrack = null; }
    if (ST.url) { try { URL.revokeObjectURL(ST.url); } catch (e) { /* ok */ } ST.url = ''; }
    const player = $('#vid-player');
    if (player) { player.pause(); player.hidden = true; player.removeAttribute('src'); }

    ST.demo = true;
    ST.demoPlay = true;
    ST.demoT = 0.4;
    ST.video = null;
    ST.legenda = null;
    ST.videoNome = 'Cena de exemplo · Viva Surdo';
    ST.legendaNome = 'demo.srt';
    ST.cues = DEMO_CENAS.map(c => ({ ini: c.ini, fim: c.fim, texto: c.texto }));
    ST.atual = -1;
    ST.cueSig = '';

    const drop = $('#vid-dropzone');
    const palco = $('#vid-cinema-palco');
    const demoBox = $('#vid-demo-box');
    const nome = $('#vid-nome');
    const limparBtn = $('#vid-limpar');
    const btPlay = $('#vid-demo-play');

    if (drop) drop.hidden = true;
    if (palco) palco.hidden = false;
    if (demoBox) demoBox.hidden = false;
    if (limparBtn) limparBtn.hidden = false;
    if (nome) nome.textContent = ST.videoNome + ' · 6 falas';
    if (btPlay) btPlay.textContent = '⏸ Pausar';

    desenharCanvasDemo(ST.demoT);
    setStatus('A reproduzir filme de exemplo com overlay 3D da sinalizadora. Podes arrastar a janela ou mudar de canto.');
    await montarAvatarNoOverlay();
    pintarListaFalas();
    irParaFala(0);
    iniciarLoop();
  }

  function pararDemo() {
    ST.demo = false;
    ST.demoPlay = false;
    ST.demoT = 0;
  }

  function limparTudo() {
    pararDemo();
    pararMic();
    if (ST.limparTrack) { ST.limparTrack(); ST.limparTrack = null; }
    if (ST.url) { try { URL.revokeObjectURL(ST.url); } catch (e) { /* ok */ } ST.url = ''; }
    const player = $('#vid-player');
    if (player) { try { player.pause(); } catch (e) { /* ok */ } player.removeAttribute('src'); player.load(); }
    ST.video = null;
    ST.legenda = null;
    ST.videoNome = '';
    ST.legendaNome = '';
    ST.cues = [];
    ST.atual = -1;
    ST.cueSig = '';
    ST.beats = [];
    ST.passos = [];
    ST.poses = null;
    ST.svgBeats = [];

    const drop = $('#vid-dropzone');
    const palco = $('#vid-cinema-palco');
    const nome = $('#vid-nome');
    const limparBtn = $('#vid-limpar');
    if (drop) drop.hidden = false;
    if (palco) palco.hidden = true;
    if (nome) nome.textContent = 'Nenhum filme aberto';
    if (limparBtn) limparBtn.hidden = true;

    const b = bridge();
    if (b.devolverAvatar) b.devolverAvatar();
    setStatus('Escolhe um filme (.mp4/.mov/.webm) e as legendas (.srt/.vtt/.ass), ou experimenta o filme de exemplo.');
    pintarListaFalas();
  }

  /* ---------------- Microfone sobre filme sem legendas ---------------- */
  function pararMic() {
    ST.micAtivo = false;
    if (global.AO_VIVO && global.AO_VIVO.ligado()) global.AO_VIVO.parar();
    const bt = $('#vid-mic');
    if (bt) {
      bt.setAttribute('aria-pressed', 'false');
      bt.classList.remove('ativo');
      bt.textContent = 'Ouvir áudio pelo microfone';
    }
  }

  function alternarMic() {
    if (!global.AO_VIVO || !global.AO_VIVO.suportado()) {
      setStatus('Este browser não suporta reconhecimento de fala (usa Chrome ou Edge).', true);
      return;
    }
    if (ST.micAtivo) {
      pararMic();
      setStatus('Microfone desligado. As falas captadas ficaram na lista para rever ou exportar em .srt.');
      return;
    }
    const ok = global.AO_VIVO.iniciar({
      aoProvisorio: (txt) => {
        const cc = $('#vid-cc');
        const ccTxt = $('#vid-cc-txt');
        if (cc) cc.hidden = !ST.mostrarCC;
        if (ccTxt) ccTxt.textContent = '… ' + txt;
      },
      aoFrase: (frase) => {
        const t = tempoAtual();
        const cue = { ini: t, fim: t + 3.6, texto: frase };
        ST.cues.push(cue);
        ST.atual = ST.cues.length - 1;
        ST.cueSig = ST.atual + ':' + frase;
        prepararCueNoOverlay(cue);
        pintarListaFalas();
        iniciarLoop();
      },
      aoErro: (erro, fatal) => {
        if (fatal) {
          pararMic();
          setStatus('Não foi possível aceder ao microfone (' + erro + ').', true);
        }
      },
    });
    if (ok) {
      ST.micAtivo = true;
      const bt = $('#vid-mic');
      if (bt) {
        bt.setAttribute('aria-pressed', 'true');
        bt.classList.add('ativo');
        bt.textContent = 'Parar microfone';
      }
      setStatus('Microfone ligado: aproxima do som do filme para gerar legendas e sinais ao vivo.');
    }
  }

  /* ---------------- Montagem do Avatar 3D no Overlay ---------------- */
  async function montarAvatarNoOverlay() {
    const palco = $('#vid-ov-palco');
    if (!palco) return;
    if (!(global.AVATAR && global.SINAL3D)) {
      desenharFallbackSvg(-1);
      return;
    }
    try {
      const b = bridge();
      await global.AVATAR.init(palco, { progresso: b.espera3d });
      if (!ST.ativo) {
        if (b.devolverAvatar) b.devolverAvatar();
        return;
      }
      const esp = palco.querySelector('.vid-ov-espera');
      if (esp) esp.remove();
      global.AVATAR.enquadrar('peito', 1.08);
    } catch (e) {
      desenharFallbackSvg(-1);
    }
  }

  /* ---------------- Posição, tamanho, opacidade e arrasto do overlay ---------------- */
  function aplicarEstiloOverlay() {
    const cinema = $('#vid-cinema-palco');
    const ov = $('#vid-overlay');
    const reabrir = $('#vid-reabrir-ov');
    if (!cinema || !ov) return;

    cinema.classList.toggle('pos-lado', ST.pos === 'lado');
    ov.classList.remove('pos-br', 'pos-bl', 'pos-tr', 'pos-tl', 'tam-p', 'tam-m', 'tam-g');
    if (ST.pos !== 'lado') ov.classList.add('pos-' + ST.pos);
    ov.classList.add('tam-' + ST.tam);
    ov.style.setProperty('--vid-opac', String((ST.opac / 100).toFixed(2)));
    ov.hidden = ST.oculto;
    if (reabrir) reabrir.hidden = !ST.oculto;

    if (ST.dragX == null || ST.pos === 'lado') {
      ov.style.left = '';
      ov.style.top = '';
      ov.style.right = '';
      ov.style.bottom = '';
    } else {
      ov.style.left = ST.dragX + 'px';
      ov.style.top = ST.dragY + 'px';
      ov.style.right = 'auto';
      ov.style.bottom = 'auto';
    }

    $$('[data-vid-pos]').forEach(b => b.classList.toggle('on', b.dataset.vidPos === ST.pos));
    $$('[data-vid-tam]').forEach(b => b.classList.toggle('on', b.dataset.vidTam === ST.tam));
    const ccBtn = $('#vid-cc-toggle');
    if (ccBtn) {
      ccBtn.classList.toggle('on', ST.mostrarCC);
      ccBtn.setAttribute('aria-pressed', String(ST.mostrarCC));
    }
    const cc = $('#vid-cc');
    if (cc) cc.hidden = !ST.mostrarCC || !ST.cues.length;
    const syncLbl = $('#vid-sync-val');
    if (syncLbl) syncLbl.textContent = (ST.offset >= 0 ? '+' : '') + ST.offset.toFixed(1).replace('.', ',') + 's';
  }

  function ligarArrastoOverlay() {
    const handle = $('#vid-ov-drag');
    const ov = $('#vid-overlay');
    const cinema = $('#vid-cinema-palco');
    if (!handle || !ov || !cinema) return;

    let arrastando = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;

    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || ST.pos === 'lado') return;
      arrastando = true;
      handle.setPointerCapture(e.pointerId);
      const cr = cinema.getBoundingClientRect();
      const or = ov.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = or.left - cr.left;
      origTop = or.top - cr.top;
      ov.classList.add('arrastando');
    });

    handle.addEventListener('pointermove', (e) => {
      if (!arrastando) return;
      const cr = cinema.getBoundingClientRect();
      const or = ov.getBoundingClientRect();
      const nx = Math.max(8, Math.min(cr.width - or.width - 8, origLeft + (e.clientX - startX)));
      const ny = Math.max(8, Math.min(cr.height - or.height - 8, origTop + (e.clientY - startY)));
      ST.dragX = Math.round(nx);
      ST.dragY = Math.round(ny);
      ov.style.left = ST.dragX + 'px';
      ov.style.top = ST.dragY + 'px';
      ov.style.right = 'auto';
      ov.style.bottom = 'auto';
    });

    const soltar = () => {
      if (!arrastando) return;
      arrastando = false;
      ov.classList.remove('arrastando');
    };
    handle.addEventListener('pointerup', soltar);
    handle.addEventListener('pointercancel', soltar);
  }

  /* ---------------- Vista HTML ---------------- */
  function vista() {
    carregarPrefs();
    return `
    <section class="entrada vid-topo-sec">
      <p class="kicker">Vídeos e Filmes · Overlay 3D</p>
      <h1>Vê qualquer vídeo com a sinalizadora por cima.</h1>
      <p class="sub">Carrega um filme com legendas (.srt, .vtt, .ass ou embutidas em MP4/MOV), ou testa a cena de exemplo. A janela da sinalizadora acompanha cada fala em tempo real e funciona em ecrã inteiro.</p>
    </section>

    <section class="vid-acoes-topo" aria-label="Abrir vídeo e legendas">
      <label class="bt primario vid-btn-file">
        Escolher filme e legendas
        <input type="file" id="vid-files" multiple accept="video/*,.mp4,.m4v,.mov,.webm,.ogv,.ogg,.mkv,.avi,.srt,.vtt,.ass,.ssa,text/plain">
      </label>
      <label class="bt vid-btn-file">
        Escolher pasta do filme
        <input type="file" id="vid-pasta" webkitdirectory directory multiple>
      </label>
      <label class="bt vid-btn-file">
        Adicionar / trocar legendas
        <input type="file" id="vid-sub-so" accept=".srt,.vtt,.ass,.ssa,text/plain">
      </label>
      <button class="bt" id="vid-demo-btn" type="button">Experimentar filme de exemplo</button>
      <button class="bt" id="vid-limpar" type="button" hidden>Fechar filme</button>
    </section>

    <p class="recado vid-estado" id="vid-estado" role="status">Escolhe um filme e as legendas, arrasta os ficheiros para baixo, ou carrega em «Experimentar filme de exemplo».</p>

    <div class="vid-dropzone" id="vid-dropzone">
      <div class="vid-drop-ico" aria-hidden="true">🎬</div>
      <h2>Arrasta um filme ou episódio para aqui</h2>
      <p>Suporta <strong>MP4, MOV, WebM</strong> com legendas embutidas (3GPP/tx3g) ou ficheiros <strong>.srt, .vtt, .ass, .ssa</strong> ao lado. Tudo fica no teu aparelho.</p>
      <div class="vid-drop-acoes">
        <button class="bt primario" id="vid-demo-btn-2" type="button">Ver filme de exemplo com overlay 3D</button>
      </div>
    </div>

    <div class="vid-cinema-palco" id="vid-cinema-palco" hidden>
      <div class="vid-tela">
        <video id="vid-player" class="vid-player" controls playsinline preload="metadata" aria-label="Leitor de vídeo"></video>
        <div class="vid-demo-box" id="vid-demo-box" hidden>
          <canvas id="vid-demo-canvas" width="960" height="540" aria-label="Cena de vídeo de exemplo"></canvas>
          <div class="vid-demo-barra">
            <button class="bt primario" id="vid-demo-play" type="button">⏸ Pausar</button>
            <input type="range" id="vid-demo-prog" min="0" max="1000" value="0" aria-label="Posição do vídeo de exemplo">
            <span class="vid-demo-tempo" id="vid-demo-tempo">0:00 / 0:26</span>
          </div>
        </div>
        <div class="vid-cc" id="vid-cc" hidden>
          <p class="vid-cc-txt" id="vid-cc-txt"></p>
          <div class="vid-cc-chips" id="vid-cc-chips" aria-label="Sinais da fala"></div>
        </div>
        <button class="vid-reabrir-ov" id="vid-reabrir-ov" type="button" hidden>Mostrar sinalizadora (O)</button>
      </div>

      <aside class="vid-overlay pos-br tam-m" id="vid-overlay" aria-label="Janela overlay da sinalizadora 3D">
        <div class="vid-ov-cabeca" id="vid-ov-drag" title="Arrasta para mover a janela">
          <span class="vid-ov-titulo">Agatha · Overlay</span>
          <span class="vid-ov-palavra" id="vid-ov-palavra">Em repouso</span>
          <button class="vid-ov-fechar" id="vid-ov-ocultar" type="button" aria-label="Ocultar janela da sinalizadora" title="Ocultar (O)">×</button>
        </div>
        <div class="vid-ov-palco" id="vid-ov-palco">
          <p class="vid-ov-espera">A preparar sinalizadora 3D…</p>
        </div>
      </aside>
    </div>

    <section class="vid-barra" aria-label="Controlos do overlay e sincronia">
      <div class="vid-barra-grupo">
        <span class="vid-barra-rotulo" id="vid-nome">Nenhum filme aberto</span>
      </div>
      <div class="vid-barra-grupo" role="group" aria-label="Posição da janela">
        <span class="vid-lbl">Posição:</span>
        <button type="button" class="vid-chip on" data-vid-pos="br" title="Canto inferior direito">↘ Dir</button>
        <button type="button" class="vid-chip" data-vid-pos="bl" title="Canto inferior esquerdo">↙ Esq</button>
        <button type="button" class="vid-chip" data-vid-pos="tr" title="Canto superior direito">↗ Sup</button>
        <button type="button" class="vid-chip" data-vid-pos="tl" title="Canto superior esquerdo">↖ Sup</button>
        <button type="button" class="vid-chip" data-vid-pos="lado" title="Colocar sinalizadora ao lado do vídeo">◫ Lado a lado</button>
      </div>
      <div class="vid-barra-grupo" role="group" aria-label="Tamanho da janela">
        <span class="vid-lbl">Tamanho:</span>
        <button type="button" class="vid-chip" data-vid-tam="p">P</button>
        <button type="button" class="vid-chip on" data-vid-tam="m">M</button>
        <button type="button" class="vid-chip" data-vid-tam="g">G</button>
      </div>
      <div class="vid-barra-grupo">
        <label class="vid-lbl" for="vid-opac">Fundo:</label>
        <input id="vid-opac" type="range" min="60" max="100" value="${ST.opac}" aria-label="Opacidade do fundo do overlay">
      </div>
      <div class="vid-barra-grupo" role="group" aria-label="Sincronia das legendas">
        <span class="vid-lbl">Sincronia:</span>
        <button type="button" class="vid-chip" id="vid-sync-menos" title="Adiantar sinais 0,5s">−0,5s</button>
        <span class="vid-sync-val" id="vid-sync-val">+0,0s</span>
        <button type="button" class="vid-chip" id="vid-sync-mais" title="Atrasar sinais 0,5s">+0,5s</button>
      </div>
      <div class="vid-barra-grupo">
        <button type="button" class="vid-chip on" id="vid-cc-toggle" aria-pressed="true">Legendas CC</button>
        <button type="button" class="vid-chip" id="vid-fullscreen">Ecrã inteiro c/ overlay</button>
        <button type="button" class="vid-chip" id="vid-mic" aria-pressed="false">Ouvir áudio pelo microfone</button>
      </div>
    </section>

    <section class="vid-painel-falas" aria-label="Falas do filme">
      <div class="vid-falas-topo">
        <div class="vid-falas-nav">
          <button class="bt" id="vid-prev" type="button" disabled>‹ Fala anterior</button>
          <button class="bt" id="vid-next" type="button" disabled>Fala seguinte ›</button>
          <span class="vid-contas" id="vid-contas">0 falas</span>
        </div>
        <div class="vid-falas-exp">
          <input class="vid-busca" id="vid-busca" type="search" placeholder="Procurar fala no filme…" aria-label="Procurar fala no filme">
          <button class="bt" id="vid-exportar" type="button" disabled>Exportar glosas (.txt)</button>
          <button class="bt" id="vid-exportar-srt" type="button" disabled>Exportar .srt</button>
        </div>
      </div>
      <ul class="vid-lista" id="vid-cues" aria-label="Lista de falas">
        <li class="vid-vazio">Ainda sem legendas. Escolhe um filme com legendas (.srt/.vtt/.ass) ou experimenta o filme de exemplo.</li>
      </ul>
    </section>

    <section class="vid-ext-card" aria-label="Overlay noutros sites">
      <div class="vid-ext-info">
        <h2>Queres usar o overlay no YouTube, Netflix ou noutros sites?</h2>
        <p>Instala a extensão <strong>Agatha Signer</strong> para o Chrome: ela lê as legendas visíveis do vídeo no navegador e mostra a janela flutuante do Viva Surdo por cima de qualquer página.</p>
      </div>
      <a class="bt primario" href="extensao/agatha-signer.zip" download>Descarregar extensão Chrome (.zip)</a>
    </section>

    <details class="nota">
      <summary>O que esta página não faz</summary>
      <p><strong>Transcrever o som de um vídeo sem legendas automaticamente:</strong> sem servidor externo não é possível processar o ficheiro de áudio inteiro; quando não tens ficheiro de legendas, podes ligar o botão «Ouvir áudio pelo microfone» (no Chrome/Edge) para captar as falas ao vivo.</p>
      <p><strong>Ler legendas queimadas na imagem:</strong> texto gravado directamente nos pixéis do vídeo exige OCR por fotograma e não é lido aqui.</p>
      <p><strong>Traduzir para LGA:</strong> a glosa e as poses são material de estudo por validar — não substituem um intérprete surdo de Língua Gestual Angolana.</p>
    </details>`;
  }

  /* ---------------- Ligar eventos ---------------- */
  function ligar() {
    ST.ativo = true;
    carregarPrefs();
    aplicarEstiloOverlay();
    ligarArrastoOverlay();

    const files = $('#vid-files');
    const pasta = $('#vid-pasta');
    const subSo = $('#vid-sub-so');
    if (files) files.addEventListener('change', (e) => { abrirFicheiros(e.target.files); e.target.value = ''; });
    if (pasta) pasta.addEventListener('change', (e) => { abrirFicheiros(e.target.files); e.target.value = ''; });
    if (subSo) subSo.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) carregarLegendaSozinha(f);
    });

    const dz = $('#vid-dropzone');
    const palco = $('#vid-cinema-palco');
    [dz, palco].forEach((alvo) => {
      if (!alvo) return;
      alvo.addEventListener('dragover', (e) => { e.preventDefault(); alvo.classList.add('arrastar'); });
      alvo.addEventListener('dragleave', () => alvo.classList.remove('arrastar'));
      alvo.addEventListener('drop', (e) => {
        e.preventDefault();
        alvo.classList.remove('arrastar');
        if (e.dataTransfer && e.dataTransfer.files) abrirFicheiros(e.dataTransfer.files);
      });
    });

    const btDemo = $('#vid-demo-btn');
    const btDemo2 = $('#vid-demo-btn-2');
    if (btDemo) btDemo.addEventListener('click', iniciarDemo);
    if (btDemo2) btDemo2.addEventListener('click', iniciarDemo);
    const btLimpar = $('#vid-limpar');
    if (btLimpar) btLimpar.addEventListener('click', limparTudo);

    const demoPlay = $('#vid-demo-play');
    const demoProg = $('#vid-demo-prog');
    if (demoPlay) {
      demoPlay.addEventListener('click', () => {
        if (!ST.demo) return;
        if (ST.demoT >= DEMO_DURACAO - 0.1) ST.demoT = 0;
        ST.demoPlay = !ST.demoPlay;
        demoPlay.textContent = ST.demoPlay ? '⏸ Pausar' : '▶ Reproduzir';
      });
    }
    if (demoProg) {
      demoProg.addEventListener('input', () => {
        if (!ST.demo) return;
        ST.demoT = (Number(demoProg.value) / 1000) * DEMO_DURACAO;
        desenharCanvasDemo(ST.demoT);
      });
    }

    const player = $('#vid-player');
    if (player) {
      player.addEventListener('seeked', () => {
        ST.atual = -1;
        ST.cueSig = '';
      });
    }

    $$('[data-vid-pos]').forEach(b => b.addEventListener('click', () => {
      ST.pos = b.dataset.vidPos;
      ST.dragX = null;
      ST.dragY = null;
      aplicarEstiloOverlay();
      guardarPrefs();
      if (global.AVATAR && global.AVATAR.pronto) setTimeout(() => global.AVATAR.enquadrar('peito', 1.08), 80);
    }));

    $$('[data-vid-tam]').forEach(b => b.addEventListener('click', () => {
      ST.tam = b.dataset.vidTam;
      aplicarEstiloOverlay();
      guardarPrefs();
    }));

    const opac = $('#vid-opac');
    if (opac) opac.addEventListener('input', () => {
      ST.opac = Number(opac.value);
      aplicarEstiloOverlay();
      guardarPrefs();
    });

    const sMenos = $('#vid-sync-menos');
    const sMais = $('#vid-sync-mais');
    if (sMenos) sMenos.addEventListener('click', () => { ST.offset = Math.round((ST.offset - 0.5) * 10) / 10; ST.atual = -1; aplicarEstiloOverlay(); });
    if (sMais) sMais.addEventListener('click', () => { ST.offset = Math.round((ST.offset + 0.5) * 10) / 10; ST.atual = -1; aplicarEstiloOverlay(); });

    const ccToggle = $('#vid-cc-toggle');
    if (ccToggle) ccToggle.addEventListener('click', () => {
      ST.mostrarCC = !ST.mostrarCC;
      aplicarEstiloOverlay();
      guardarPrefs();
    });

    const fsBtn = $('#vid-fullscreen');
    if (fsBtn) fsBtn.addEventListener('click', async () => {
      const box = $('#vid-cinema-palco');
      if (!box) return;
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await box.requestFullscreen();
      } catch (e) {
        box.classList.toggle('cheio');
      }
    });

    const ovOcultar = $('#vid-ov-ocultar');
    const ovReabrir = $('#vid-reabrir-ov');
    if (ovOcultar) ovOcultar.addEventListener('click', () => { ST.oculto = true; aplicarEstiloOverlay(); });
    if (ovReabrir) ovReabrir.addEventListener('click', () => { ST.oculto = false; aplicarEstiloOverlay(); });

    const micBtn = $('#vid-mic');
    if (micBtn) micBtn.addEventListener('click', alternarMic);

    const prev = $('#vid-prev');
    const next = $('#vid-next');
    if (prev) prev.addEventListener('click', () => irParaFala(ST.atual <= 0 ? 0 : ST.atual - 1));
    if (next) next.addEventListener('click', () => irParaFala(ST.atual + 1));

    const cuesUl = $('#vid-cues');
    if (cuesUl) cuesUl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fala]');
      if (b) irParaFala(Number(b.dataset.fala));
    });

    const busca = $('#vid-busca');
    if (busca) busca.addEventListener('input', () => { ST.filtro = busca.value; pintarListaFalas(); });

    const expTxt = $('#vid-exportar');
    if (expTxt) expTxt.addEventListener('click', () => {
      if (!ST.cues.length) return;
      const b = bridge();
      const linhas = [
        'VIVA SURDO — GLOSA DE VÍDEO FALA A FALA',
        'Vídeo: ' + (ST.videoNome || '—') + ' · Legendas: ' + (ST.legendaNome || '—'),
        'Gerado em ' + new Date().toISOString() + ' · ' + ST.cues.length + ' falas',
        '',
      ];
      ST.cues.forEach((c, i) => {
        const res = b.analisarEmBeats ? b.analisarEmBeats(c.texto) : { frases: [] };
        const glosa = res.frases && res.frases[0] && global.glosaTexto ? global.glosaTexto(res.frases[0]) : '—';
        linhas.push(String(i + 1).padStart(3, '0') + ' [' + fmtTempo(c.ini) + ' → ' + fmtTempo(c.fim) + '] ' + c.texto);
        linhas.push('    GLOSA: ' + glosa);
      });
      baixar('vivasurdo-glosa-' + (baseNome(ST.videoNome || ST.legendaNome) || 'video') + '.txt',
        linhas.join('\n') + '\n', 'text/plain;charset=utf-8');
    });

    const expSrt = $('#vid-exportar-srt');
    if (expSrt) expSrt.addEventListener('click', () => {
      if (!ST.cues.length) return;
      const srt = ST.cues.map((c, i) =>
        (i + 1) + '\n' + fmtSrt(c.ini) + ' --> ' + fmtSrt(c.fim) + '\n' + c.texto + '\n'
      ).join('\n');
      baixar('vivasurdo-' + (baseNome(ST.videoNome || ST.legendaNome) || 'legendas') + '.srt',
        srt, 'text/plain;charset=utf-8');
    });

    document.addEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (!ST.ativo || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return;
    if ((e.key === 'o' || e.key === 'O') && !$('#vid-dropzone')?.hidden === false) {
      e.preventDefault();
      ST.oculto = !ST.oculto;
      aplicarEstiloOverlay();
    }
  }

  function desmontar() {
    if (!ST.ativo) return;
    ST.ativo = false;
    document.removeEventListener('keydown', onKey);
    if (ST.raf) { cancelAnimationFrame(ST.raf); ST.raf = 0; }
    pararDemo();
    pararMic();
    if (ST.limparTrack) { ST.limparTrack(); ST.limparTrack = null; }
    if (ST.url) { try { URL.revokeObjectURL(ST.url); } catch (e) { /* ok */ } ST.url = ''; }
    const player = $('#vid-player');
    if (player) { try { player.pause(); } catch (e) { /* ok */ } player.removeAttribute('src'); }
    ST.cues = [];
    ST.atual = -1;
    ST.cueSig = '';
    const b = bridge();
    if (b.devolverAvatar) b.devolverAvatar();
  }

  global.VIDEO_MODO = {
    vista,
    ligar,
    desmontar,
    pararVideo: () => {
      ST.demoPlay = false;
      const p = $('#vid-player');
      if (p) try { p.pause(); } catch (e) { /* ok */ }
    },
  };
})(window);
