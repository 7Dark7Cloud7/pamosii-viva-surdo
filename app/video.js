/* ============================================================================
   VIDEO — Leitor de vídeos, filmes, YouTube, captura ao vivo e áudios
           com janela overlay da sinalizadora 3D + exportação de vídeo/áudio.
   ----------------------------------------------------------------------------
     1. Abre qualquer vídeo (.mp4, .m4v, .mov, .webm, .ogv, .mkv, .avi),
        áudio (WhatsApp .ogg/.opus/.mp3/.wav/.m4a) e legendas (.srt/.vtt/.ass).
     2. Extrai legendas embutidas dentro de MP4/MOV (faixas ISO-BMFF tx3g) e
        trilhas HTML5 textTracks localmente no aparelho.
     3. Carrega links do YouTube: busca a transcrição online em /api/youtube e
        sincroniza a sinalizadora 3D com o player embutido.
     4. Captura qualquer vídeo ao vivo no ecrã (getDisplayMedia) e faz scan de
        legendas visíveis na imagem (TextDetector nativo ou /api/ocr).
     5. Extrai a banda sonora de um vídeo para .wav (100% local) e grava o
        vídeo com a animação do boneco 3D aplicada directamente em .webm.
   ============================================================================ */
(function (global) {
  'use strict';

  const VIDEO_EXT = ['mp4', 'm4v', 'mov', 'webm', 'ogv', 'ogg', 'mkv', 'avi'];
  const AUDIO_EXT = ['mp3', 'wav', 'ogg', 'opus', 'm4a', 'aac', 'flac'];
  const SUB_EXT = ['srt', 'vtt', 'ass', 'ssa'];
  const MAX_FALAS = 1200;
  const MAX_AUDIO_MIN = 15;

  const DEMO_BASICO = [
    { ini: 0.4, fim: 4.4, texto: 'Bom dia! Onde fica a escola?', corA: '#12386E', corB: '#1F5FA8', cena: 'Manhã na cidade · Luanda' },
    { ini: 4.6, fim: 8.6, texto: 'A minha mãe trabalha no hospital.', corA: '#134957', corB: '#1B7B7E', cena: 'Caminho de casa · Família' },
    { ini: 8.8, fim: 13.0, texto: 'Amanhã eu vou estudar com a minha família.', corA: '#1F3A70', corB: '#3863B8', cena: 'Plano para amanhã' },
    { ini: 13.2, fim: 17.2, texto: 'Eu quero água e pão, por favor.', corA: '#4A2B5E', corB: '#7B4696', cena: 'Mesa do almoço' },
    { ini: 17.4, fim: 21.4, texto: 'A casa é grande e bonita.', corA: '#15473E', corB: '#1F7A68', cena: 'Chegada a casa' },
    { ini: 21.6, fim: 25.8, texto: 'Muito bem, obrigado! Até amanhã.', corA: '#102C5C', corB: '#1C4F9C', cena: 'Despedida' },
  ];
  const DEMO_BILLY = [
    { ini: 0.4, fim: 5.0, texto: 'Hoje Deus chama cada pessoa com amor e verdade.', corA: '#1C2541', corB: '#3A506B', cena: 'Billy Graham · Mensagem de Fé' },
    { ini: 5.2, fim: 9.8, texto: 'Muitas famílias sentem tristeza e medo no coração.', corA: '#243B55', corB: '#141E30', cena: 'Billy Graham · A Caminhada' },
    { ini: 10.0, fim: 14.8, texto: 'Mas Jesus traz paz, esperança e luz para a nossa casa.', corA: '#1A365D', corB: '#2B6CB0', cena: 'Billy Graham · Esperança' },
    { ini: 15.0, fim: 19.8, texto: 'Não estás sozinho: Deus vê e ajuda o teu caminho.', corA: '#234E52', corB: '#2C7A7B', cena: 'Billy Graham · Confiança' },
    { ini: 20.0, fim: 24.8, texto: 'Aprende a amar o amigo, o pai, a mãe e o irmão.', corA: '#2D3748', corB: '#4A5568', cena: 'Billy Graham · Amor ao Próximo' },
    { ini: 25.0, fim: 29.8, texto: 'Hoje é o dia certo para escolher o bem e a fé.', corA: '#1E3A8A', corB: '#3B82F6', cena: 'Billy Graham · Decisão' },
    { ini: 30.0, fim: 34.4, texto: 'Caminha com alegria, verdade e coração aberto.', corA: '#134E4A', corB: '#0F766E', cena: 'Billy Graham · Vida Nova' },
    { ini: 34.6, fim: 38.0, texto: 'Muito obrigado! Deus abençoe a tua família.', corA: '#172554', corB: '#1D4ED8', cena: 'Billy Graham · Bênção Final' },
  ];
  let DEMO_CENAS = DEMO_BASICO;
  let DEMO_DURACAO = 26.2;
  let DEMO_TIPO = 'basico';

  const ST = {
    ativo: false,
    video: null,
    audioFich: null,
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
    pos: 'lado',
    tam: 'm',
    opac: 94,
    mostrarCC: true,
    dragX: null,
    dragY: null,
    beats: [],
    passos: [],
    poses: null,
    inicio: [],
    total: 0,
    cueSig: '',
    svgBeats: [],
    raf: 0,
    lastTs: 0,
    demo: false,
    demoPlay: false,
    demoT: 0,
    demoVel: 1,
    ytId: '',
    ytTempo: 0,
    ytDur: 0,
    ytTocando: false,
    ytVel: 1,
    ytMuted: false,
    ytPronto: false,
    ytPingTimer: 0,
    urlDireta: '',
    sinalPausado: false,
    sinalVel: 1.35,
    cueFator: 1,
    cargaSeq: 0,
    ecraStream: null,
    scanAtivo: false,
    scanTimer: 0,
    scanUltTexto: '',
    scanHash: 0,
    scanBusy: false,
    gravando: false,
    gravRec: null,
    gravChunks: [],
    gravCanvas: null,
    gravTimer: 0,
    gravIni: 0,
    micAtivo: false,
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
    return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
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
    const url = URL.createObjectURL(conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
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
    return String(linha || '').replace(/<[^>]*>/g, '').replace(/\{[^}]*\}/g, '').replace(/^\s*[-•]\s?/, '').trim();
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
      if (/^format\s*:/i.test(t)) { formato = t.slice(t.indexOf(':') + 1).split(',').map(x => x.trim()); return; }
      const m = t.match(/^dialogue\s*:\s*(.+)$/i);
      if (!m) return;
      const campos = m[1].split(',');
      const iIni = formato.findIndex(x => /^start$/i.test(x));
      const iFim = formato.findIndex(x => /^end$/i.test(x));
      const iTxt = formato.findIndex(x => /^text$/i.test(x));
      if (iIni < 0 || iFim < 0 || iTxt < 0 || campos.length <= Math.max(iIni, iFim, iTxt)) return;
      const ini = parseHora(campos[iIni]), fim = parseHora(campos[iFim]);
      if (ini == null || fim == null) return;
      const corpo = limparLinha(campos.slice(iTxt).join(',').replace(/\\[Nnh]/g, ' '));
      if (corpo) cues.push({ ini, fim: Math.max(fim, ini + 0.3), texto: corpo });
    });
    return cues.sort((a, b) => a.ini - b.ini);
  }

  function parseLegendas(bruto) {
    const texto = String(bruto || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (/^\s*\[(script info|events)\]/im.test(texto) || /^\s*dialogue\s*:/im.test(texto)) return parseAss(texto);
    const cues = [];
    texto.split(/\n{2,}/).forEach((bloco) => {
      const linhas = bloco.split('\n').map(l => l.trim()).filter(Boolean);
      if (!linhas.length || /^(NOTE|STYLE|WEBVTT)/i.test(linhas[0])) return;
      const i = linhas.findIndex(l => l.includes('-->'));
      if (i < 0) return;
      const partes = linhas[i].split('-->');
      const ini = parseHora(partes[0]), fim = parseHora(partes[1]);
      if (ini == null || fim == null) return;
      const corpo = linhas.slice(i + 1).map(limparLinha).filter(Boolean).join(' ');
      if (corpo) cues.push({ ini, fim: Math.max(fim, ini + 0.3), texto: corpo });
    });
    return cues.sort((a, b) => a.ini - b.ini);
  }

  function descodificarTexto(buffer) {
    const bytes = new Uint8Array(buffer || new ArrayBuffer(0));
    const utf8 = new TextDecoder('utf-8').decode(bytes);
    if (utf8.indexOf('\uFFFD') < 0) return utf8;
    try { return new TextDecoder('windows-1252').decode(bytes); } catch (e) { return utf8; }
  }

  /* ---------------- Leitor ISO-BMFF (legendas dentro de MP4/MOV) ---------------- */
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

  /* ---------------- Emparelhamento ---------------- */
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

  function pontuarLegenda(sub, midia) {
    const bs = baseNome(sub.name), bv = midia ? baseNome(midia.name) : '';
    let p = 0;
    if (bv && bs && bs === bv) p += 100;
    else if (bv && bs && (bs.includes(bv) || bv.includes(bs))) p += 40;
    const id = idiomaNome(sub.name);
    if (id === 'pt') p += 25;
    else if (id) p += 5;
    if (/forced/i.test(sub.name)) p -= 25;
    return p;
  }

  /* ---------------- Sincronização com Overlay 3D ---------------- */
  function tempoAtual() {
    if (ST.demo) return ST.demoT;
    if (ST.ytId) return ST.ytTempo;
    if (ST.audioFich) {
      const a = $('#vid-audio-player');
      return a ? (Number(a.currentTime) || 0) : 0;
    }
    const v = $('#vid-player');
    return v ? (Number(v.currentTime) || 0) : 0;
  }

  function estaTocando() {
    if (ST.demo) return ST.demoPlay;
    if (ST.ytId) return ST.ytTocando;
    if (ST.audioFich) {
      const a = $('#vid-audio-player');
      return !!(a && !a.paused && !a.ended);
    }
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

  const POSE_CACHE = new Map();

  function compilarCue(cue) {
    const b = bridge();
    if (!cue || !b.analisarEmBeats) return null;
    const key = cue.ini + ':' + cue.fim + ':' + cue.texto;
    if (POSE_CACHE.has(key)) return POSE_CACHE.get(key);

    const res = b.analisarEmBeats(cue.texto);
    const beatsRaw = res && res.beats ? res.beats : [];
    const cueDurMs = Math.max(1200, (cue.fim - cue.ini) * 1000);
    const brutoMs = beatsRaw.reduce((s, x) => s + (x.dur || 600), 0);
    const fatorPacing = brutoMs > cueDurMs ? Math.max(0.55, cueDurMs / brutoMs) : 1;
    const beats = beatsRaw.map(x => Object.assign({}, x, { dur: Math.max(110, Math.round((x.dur || 600) * fatorPacing)) }));

    let passos = [], inicio = [], total = 0, poses = null;
    if (global.AVATAR && global.AVATAR.pronto && global.SINAL3D && beats.length) {
      passos = global.SINAL3D.sequencia(beats);
      passos.forEach((p) => {
        if (inicio[p.beat] === undefined) inicio[p.beat] = total;
        total += p.dur;
      });
      poses = passos.length ? global.AVATAR.prepararPoses(passos) : [];
    }
    const item = { beats, passos, inicio, total, poses, fatorPacing };
    if (POSE_CACHE.size > 40) POSE_CACHE.delete(POSE_CACHE.keys().next().value);
    POSE_CACHE.set(key, item);
    return item;
  }

  function preAquecerProximasPoses(idxAtual) {
    if (!(global.AVATAR && global.AVATAR.pronto)) return;
    const agendar = global.requestIdleCallback || ((fn) => setTimeout(fn, 24));
    [idxAtual + 1, idxAtual + 2, idxAtual + 3].forEach((i) => {
      if (i >= 0 && i < ST.cues.length) {
        const c = ST.cues[i];
        agendar(() => { if (ST.ativo) compilarCue(c); });
      }
    });
  }

  function prepararCueNoOverlay(cue) {
    const comp = compilarCue(cue);
    if (!comp) {
      ST.beats = []; ST.passos = []; ST.poses = null; ST.inicio = []; ST.total = 0;
      ST.svgBeats = [];
      if (global.AVATAR && global.AVATAR.pronto) global.AVATAR.pousar();
      pintarOverlayUI(-1);
      return;
    }
    ST.cueFator = comp.fatorPacing;
    ST.beats = comp.beats;
    ST.svgBeats = comp.beats;
    ST.passos = comp.passos;
    ST.inicio = comp.inicio;
    ST.total = comp.total;
    ST.poses = comp.poses;
    const glEl = $('#vid-ov-glosa');
    if (glEl) {
      const rotulos = [];
      ST.beats.forEach(b => { if (b.rotulo && rotulos[rotulos.length - 1] !== b.rotulo) rotulos.push(b.rotulo.toUpperCase()); });
      glEl.textContent = rotulos.slice(0, 6).join(' · ') || '—';
    }
    pintarOverlayUI(0);
    if (ST.atual >= 0) preAquecerProximasPoses(ST.atual);
  }

  function repousoCena() {
    const f = global.formaMisturar && global.FORMAS_MAO
      ? global.formaMisturar(global.FORMAS_MAO.curva, global.FORMAS_MAO.abre, 0.45)
      : 'abre';
    return {
      dir: { forma: f, pos: [-1.04, 0.96, 0.30], rot: [6, 180, 186] },
      esq: { forma: f, pos: [1.04, 0.96, 0.30], rot: [0, -180, -186] },
    };
  }

  function desenharFallbackSvg(beatIdx) {
    const palco = $('#vid-ov-palco');
    if (!palco || (global.AVATAR && global.AVATAR.pronto) || !global.maoCena) return;
    const b = ST.svgBeats[beatIdx];
    if (!b || !b.rotulo) {
      palco.innerHTML = global.maoCena(repousoCena(), 'Sinalizador em repouso');
      return;
    }
    const a = { forma: b.forma, pos: b.pos0, rot: b.rot0 };
    const e = { forma: b.forma, pos: [-b.pos0[0], b.pos0[1], b.pos0[2]], rot: [b.rot0[0], -b.rot0[1], -b.rot0[2]] };
    const rep = repousoCena();
    palco.innerHTML = global.maoCena(b.duas ? { dir: a, esq: e } : { dir: a, esq: rep.esq }, 'Sinal ' + b.rotulo);
  }

  function marcarChipAtivo(beatIdx) {
    const box = $('#vid-cc-chips');
    if (!box) return;
    $$('.vid-cc-chip', box).forEach((el) => el.classList.toggle('on', Number(el.dataset.beat) === beatIdx));
  }

  function desenharFrameOverlay(cue, seg) {
    if (!cue) {
      if (global.AVATAR && global.AVATAR.pronto) global.AVATAR.pousar();
      desenharFallbackSvg(-1);
      return;
    }
    const cueDurMs = Math.max(900, (cue.fim - cue.ini) * 1000);
    const escalaFit = (ST.total > cueDurMs) ? Math.min(2.2, ST.total / cueDurMs) : 1;
    const dec = Math.max(0, (seg - ST.offset) - cue.ini) * 1000 * ST.velOv * ST.sinalVel * escalaFit;
    if (global.AVATAR && global.AVATAR.pronto && ST.poses && ST.poses.length && ST.total > 0) {
      const t = Math.min(ST.total - 1, dec);
      let acc = 0, idx = ST.passos.length - 1;
      for (let i = 0; i < ST.passos.length; i++) {
        if (t < acc + ST.passos[i].dur) { idx = i; break; }
        acc += ST.passos[i].dur;
      }
      global.AVATAR.mostrar(ST.poses, t);
      marcarChipAtivo(ST.passos[idx].beat);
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
        } else ultimoGrupo = '';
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

  /* ---------------- Demo Canvas + Miniaturas Reais ---------------- */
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
      ctx.fillText('Legendado + Intérprete 3D Lado a Lado', 24, 182);
      ctx.fillStyle = 'rgba(15,23,42,0.55)';
      ctx.fillRect(24, 212, 432, 34);
      ctx.fillStyle = '#60A5FA';
      ctx.fillRect(24, 212, 180, 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText('“Bom dia! Hoje vamos acompanhar com sinais…”', 34, 234);
      THUMB_CACHE[id] = c.toDataURL('image/jpeg', 0.85);
      return THUMB_CACHE[id];
    } catch (e) {
      return '';
    }
  }

  function bibliotecaVideos() {
    const lista = [
      {
        id: 'yt-bg-jesus',
        preset: 'yt:6ATJ6avomUg',
        tag: 'Pregação · YouTube',
        dur: '13:32',
        titulo: 'Billy Graham — Quem é Jesus Cristo? (Legendado PT)',
        sub: 'Sermão legendado em português com intérprete 3D',
        resumo: 'Quem é Jesus Cristo. Hoje falamos sobre fé, esperança, amor e paz no coração. Deus ajuda a família e traz luz para o caminho.',
        thumb: 'https://i.ytimg.com/vi/6ATJ6avomUg/hqdefault.jpg',
      },
      {
        id: 'yt-bg-tempo',
        preset: 'yt:fazEjZZljQY',
        tag: 'Pregação · YouTube',
        dur: 'YouTube',
        titulo: 'Billy Graham — O Tempo (Legendado PT)',
        sub: 'Mensagem sobre escolhas e esperança',
        resumo: 'Hoje é o dia importante. O tempo passa rápido na vida. Cada pessoa pode escolher fazer o bem e caminhar com esperança.',
        thumb: 'https://i.ytimg.com/vi/fazEjZZljQY/hqdefault.jpg',
      },
      {
        id: 'yt-bg-ceu',
        preset: 'yt:4WcQXsENBHQ',
        tag: 'Pregação · YouTube',
        dur: 'YouTube',
        titulo: 'Billy Graham — Obstáculos ao Céu',
        sub: 'Pregação traduzida em texto e sinais',
        resumo: 'Muitas pessoas encontram problemas difíceis na vida. Mas com fé, verdade e coração aberto é possível vencer os obstáculos.',
        thumb: 'https://i.ytimg.com/vi/4WcQXsENBHQ/hqdefault.jpg',
      },
      {
        id: 'yt-excel-1',
        preset: 'yt:bSnqCqt5-sY',
        tag: 'Trabalho · YouTube',
        dur: 'Aula 1',
        titulo: 'Excel Básico — Fórmulas, Soma e Formatação',
        sub: 'Capacitação prática para o trabalho',
        resumo: 'Hoje vamos estudar computador e Excel. Aprende a somar números, organizar dinheiro numa tabela, guardar o ficheiro e trabalhar bem.',
        thumb: 'https://i.ytimg.com/vi/bSnqCqt5-sY/hqdefault.jpg',
      },
      {
        id: 'yt-canva-1',
        preset: 'yt:jxWdkoWLKlg',
        tag: 'Design · YouTube',
        dur: 'Curso',
        titulo: 'Curso de Canva Completo para Iniciantes',
        sub: 'Cria cartazes, currículos e artes visuais',
        resumo: 'Aprende a criar cartazes bonitos no Canva. Escolhe cores como azul, vermelho e amarelo, escreve o título e publica o teu trabalho.',
        thumb: 'https://i.ytimg.com/vi/jxWdkoWLKlg/hqdefault.jpg',
      },
      {
        id: 'yt-fin-1',
        preset: 'yt:LakjhD7SWRE',
        tag: 'Finanças · YouTube',
        dur: 'Aula 1',
        titulo: 'Educação Financeira — Organizando os seus Dados',
        sub: 'Controlo de receitas, despesas e poupança',
        resumo: 'Organizar o dinheiro da casa e da família. Saber quanto entra, quanto se gasta no mercado, pagar contas e guardar para o futuro.',
        thumb: 'https://i.ytimg.com/vi/LakjhD7SWRE/hqdefault.jpg',
      },
    ];

    /* Acrescentar as 3 primeiras aulas oficiais de LGA com miniaturas reais do YouTube */
    const fonte = global.FONTE_LGA || {};
    const vistos = new Set();
    Object.values(fonte).forEach((e) => {
      if (!e || !e.video || !e.aula || vistos.has(e.video) || vistos.size >= 3) return;
      vistos.add(e.video);
      lista.push({
        id: 'lga-' + e.video,
        preset: 'yt:' + e.video,
        tag: 'LGA Oficial · Viva Surdo',
        dur: 'Aula LGA',
        titulo: e.aula,
        sub: 'Canal Viva Surdo · Vocabulário em LGA',
        resumo: 'Aula de Língua Gestual Angolana. Hoje vamos aprender sinais do dia a dia com o canal Viva Surdo.',
        thumb: 'https://i.ytimg.com/vi/' + e.video + '/hqdefault.jpg',
      });
    });

    lista.push(
      {
        id: 'demo-basico',
        preset: 'demo:basico',
        tag: '0 MB · Offline',
        dur: '0:26',
        titulo: 'Vídeo Básico — Dia a dia em Angola (LGA)',
        sub: 'Saudações, família e escola sem gastar megas',
        resumo: '',
        thumb: gerarFrameThumb('demo-basico', 'Vídeo Básico — Dia a dia', '#0F294A', '#1D5CD6', 'LGA BÁSICO · 0 MB'),
      },
      {
        id: 'demo-billy',
        preset: 'demo:billy',
        tag: '0 MB · Pregação',
        dur: '0:38',
        titulo: 'Billy Graham — Fé, Esperança e Paz (0 MB)',
        sub: 'Pregação offline pronta a praticar',
        resumo: '',
        thumb: gerarFrameThumb('demo-billy', 'Billy Graham — Fé e Esperança', '#1E1B4B', '#4C1D95', 'PREGAÇÃO · 0 MB'),
      }
    );
    return lista;
  }

  function atualizarThumbAtual(src) {
    const img = $('#vid-atual-thumb');
    if (!img) return;
    if (src) {
      img.src = src;
      img.hidden = false;
    } else {
      img.removeAttribute('src');
      img.hidden = true;
    }
  }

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

    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const baseY = h * (0.58 + i * 0.11);
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        ctx.lineTo(x, baseY + Math.sin(x * 0.008 + seg * (1.2 + i * 0.4) + i) * 18);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,' + (0.06 + i * 0.03) + ')';
      ctx.fill();
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(7,17,35,0.68)';
    ctx.fillRect(28, 24, 430, 38);
    ctx.fillStyle = '#E0F2FE';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(cena.cena.toUpperCase(), 42, 48);

    const pct = Math.max(0, Math.min(1, seg / DEMO_DURACAO));
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(28, 68, 430, 4);
    ctx.fillStyle = '#60A5FA';
    ctx.fillRect(28, 68, 430 * pct, 4);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 32px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(cena.texto, w / 2, h * 0.48, w - 96);
    ctx.textAlign = 'left';

    const prog = $('#vid-demo-prog');
    if (prog) prog.value = String(Math.round(pct * 1000));
    const tempo = $('#vid-demo-tempo');
    if (tempo) tempo.textContent = fmtTempo(seg) + ' / ' + fmtTempo(DEMO_DURACAO);
  }

  /* ---------------- Extracção de Áudio (.wav) ---------------- */
  function gerarWav(buffer) {
    const ch = buffer.numberOfChannels, sr = buffer.sampleRate, n = buffer.length;
    const bytes = 44 + n * ch * 2;
    const ab = new ArrayBuffer(bytes);
    const v = new DataView(ab);
    const txt = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    txt(0, 'RIFF'); v.setUint32(4, bytes - 8, true); txt(8, 'WAVE'); txt(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true);
    v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
    txt(36, 'data'); v.setUint32(40, n * ch * 2, true);
    const canais = [];
    for (let c = 0; c < ch; c++) canais.push(buffer.getChannelData(c));
    let o = 44;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < ch; c++) {
        const s = Math.max(-1, Math.min(1, canais[c][i]));
        v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        o += 2;
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }

  async function extrairAudioWav() {
    if (!ST.video) { setStatus('Abre primeiro um ficheiro de vídeo para extrair o áudio.', true); return; }
    const bt = $('#vid-extrair-audio');
    if (bt) { bt.disabled = true; bt.textContent = 'A extrair…'; }
    setStatus('A descodificar o áudio do vídeo localmente…');
    try {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) throw new Error('sem AudioContext');
      const ctx = new AC();
      let buffer;
      try {
        buffer = await ctx.decodeAudioData(await ST.video.arrayBuffer());
      } finally {
        try { ctx.close(); } catch (e) { /* ok */ }
      }
      if (buffer.duration > MAX_AUDIO_MIN * 60) {
        setStatus('O som dura ' + Math.round(buffer.duration / 60) + ' min (o limite local é ' + MAX_AUDIO_MIN + ' min).', true);
        return;
      }
      const wav = gerarWav(buffer);
      baixar((baseNome(ST.video.name) || 'video') + '-audio.wav', wav, 'audio/wav');
      setStatus('Áudio extraído (' + fmtTempo(buffer.duration) + ' · ' + fmtTamanho(wav.size) + '). Guardado no teu aparelho.');
    } catch (e) {
      setStatus('Não foi possível descodificar a faixa de áudio deste vídeo no browser.', true);
    } finally {
      if (bt) { bt.disabled = !ST.video; bt.textContent = 'Extrair áudio (.wav)'; }
    }
  }

  /* ---------------- Gravação do Vídeo com Boneco 3D (.webm) ---------------- */
  function desenharComposicao() {
    const comp = ST.gravCanvas;
    if (!comp) return;
    const ctx = comp.getContext('2d');
    if (!ctx) return;
    const cw = comp.width, ch = comp.height;
    ctx.fillStyle = '#060D1C';
    ctx.fillRect(0, 0, cw, ch);

    const src = ST.demo ? $('#vid-demo-canvas') : $('#vid-player');
    const lado = ST.pos === 'lado';
    const vw = lado ? Math.round(cw * 0.68) : cw;

    if (src) {
      const sw = src.videoWidth || src.width || vw;
      const sh = src.videoHeight || src.height || ch;
      if (sw > 0 && sh > 0) {
        const escFit = Math.min(vw / sw, ch / sh);
        const dw = sw * escFit, dh = sh * escFit;
        ctx.drawImage(src, (vw - dw) / 2, (ch - dh) / 2, dw, dh);
      }
    }

    /* janela do boneco 3D */
    const escTam = ST.tam === 'p' ? 0.20 : ST.tam === 'g' ? 0.34 : 0.26;
    const ow = lado ? (cw - vw) : Math.round(cw * escTam);
    const oh = lado ? ch : Math.round(ow * 0.85);
    let ox = cw - ow - 16, oy = ch - oh - 48;
    if (lado) { ox = vw; oy = 0; }
    else if (ST.pos === 'bl') { ox = 16; oy = ch - oh - 48; }
    else if (ST.pos === 'tr') { ox = cw - ow - 16; oy = 16; }
    else if (ST.pos === 'tl') { ox = 16; oy = 16; }

    ctx.save();
    ctx.fillStyle = 'rgba(9, 20, 42, ' + (ST.opac / 100).toFixed(2) + ')';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(ox, oy, ow, oh, lado ? 0 : 14);
    else ctx.rect(ox, oy, ow, oh);
    ctx.fill();
    ctx.stroke();
    ctx.clip();

    const cabH = 26;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.fillRect(ox, oy, ow, cabH);
    ctx.fillStyle = '#E8F0FB';
    ctx.font = '700 12px system-ui, sans-serif';
    const pal = $('#vid-ov-palavra') ? $('#vid-ov-palavra').textContent : 'kuzayIA · LGA';
    ctx.fillText('kuzayIA Signer · ' + pal, ox + 10, oy + 17);

    if (global.AVATAR && global.AVATAR.pronto && global.AVATAR.canvas) {
      global.AVATAR.renderizarAgora();
      const avC = global.AVATAR.canvas;
      if (avC.width > 0 && avC.height > 0) {
        ctx.drawImage(avC, ox, oy + cabH, ow, oh - cabH);
      }
    }
    ctx.restore();

    /* legenda CC */
    const cue = ST.atual >= 0 ? ST.cues[ST.atual] : null;
    if (ST.mostrarCC && cue) {
      const bx = Math.round(vw * 0.06), bw = Math.round(vw * 0.88), bh = 42, by = ch - bh - 12;
      ctx.fillStyle = 'rgba(6, 13, 28, 0.84)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cue.texto.slice(0, 72), bx + bw / 2, by + 27);
      ctx.textAlign = 'left';
    }
  }

  function pararGravacaoVideo() {
    if (!ST.gravando) return;
    ST.gravando = false;
    clearInterval(ST.gravTimer);
    ST.gravTimer = 0;
    const bt = $('#vid-gravar-boneco');
    if (bt) {
      bt.classList.remove('gravando');
      bt.textContent = 'Gravar vídeo com boneco (.webm)';
    }
    if (ST.gravRec && ST.gravRec.state !== 'inactive') {
      try { ST.gravRec.stop(); } catch (e) { /* ok */ }
    }
  }

  function iniciarGravacaoVideo() {
    if (ST.gravando) { pararGravacaoVideo(); return; }
    if (!global.MediaRecorder || (!ST.video && !ST.demo && !ST.ecraStream)) {
      setStatus('Abre um vídeo local, captura de ecrã ou o filme de exemplo para gravar com o boneco.', true);
      return;
    }
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 720;
    ST.gravCanvas = c;

    const stream = c.captureStream(30);
    const v = $('#vid-player');
    if (!ST.demo && v && !v.hidden) {
      try {
        const vs = v.captureStream ? v.captureStream() : (v.mozCaptureStream ? v.mozCaptureStream() : null);
        if (vs) vs.getAudioTracks().forEach(t => stream.addTrack(t));
      } catch (e) { /* sem áudio capturável */ }
    }

    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find(m => MediaRecorder.isTypeSupported(m)) || '';
    let rec;
    try {
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch (e) {
      setStatus('Este browser não suporta gravação WebM.', true);
      return;
    }
    ST.gravChunks = [];
    ST.gravRec = rec;
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) ST.gravChunks.push(ev.data); };
    rec.onstop = () => {
      const blob = new Blob(ST.gravChunks, { type: mime || 'video/webm' });
      ST.gravChunks = [];
      ST.gravRec = null;
      ST.gravCanvas = null;
      if (blob.size > 0) {
        baixar('vivasurdo-boneco-' + (baseNome(ST.videoNome) || 'video') + '.webm', blob, 'video/webm');
        setStatus('Vídeo com boneco 3D guardado (' + fmtTamanho(blob.size) + ').');
      }
    };

    ST.gravando = true;
    ST.gravIni = Date.now();
    rec.start(250);
    const bt = $('#vid-gravar-boneco');
    if (bt) {
      bt.classList.add('gravando');
      bt.textContent = '⏹ Parar gravação (0:00)';
      ST.gravTimer = setInterval(() => {
        if (!ST.gravando) return;
        bt.textContent = '⏹ Parar gravação (' + fmtTempo((Date.now() - ST.gravIni) / 1000) + ')';
      }, 500);
    }
    setStatus('A gravar o vídeo com o overlay 3D do kuzayIA Signer… Clica em «Parar gravação» quando quiseres descarregar.');
  }

  /* ---------------- YouTube Online + Captura de Ecrã + Scan OCR ---------------- */
  function cuesDeResumo(resumo) {
    const frases = String(resumo || '').split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
    let t = 0.5;
    return frases.map((texto) => {
      const dur = Math.max(3.6, Math.min(7.0, texto.split(/\s+/).length * 0.55));
      const c = { ini: t, fim: t + dur, texto };
      t += dur + 0.4;
      return c;
    });
  }

  function extrairYtId(raw) {
    const s = String(raw || '').trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    const m = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }

  function ytCmd(func, args) {
    const f = $('#vid-yt-frame');
    if (f && f.contentWindow) {
      f.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args: args || [] }), '*');
    }
  }

  function iniciarHandshakeYt() {
    clearInterval(ST.ytPingTimer);
    let n = 0;
    const ping = () => {
      const f = $('#vid-yt-frame');
      if (!ST.ativo || !ST.ytId || !f || !f.contentWindow || ST.ytPronto || n++ > 20) {
        clearInterval(ST.ytPingTimer);
        ST.ytPingTimer = 0;
        return;
      }
      f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      ytCmd('addEventListener', ['onStateChange']);
    };
    ST.ytPingTimer = setInterval(ping, 500);
    ping();
  }

  function atualizarBarraCinema() {
    const prog = $('#vid-ctrl-prog');
    const tempo = $('#vid-ctrl-tempo');
    const playBt = $('#vid-ctrl-play');
    const muteBt = $('#vid-ctrl-mute');
    const velBt = $('#vid-ctrl-vel');

    let cur = 0, dur = 0, tocando = false, mudo = false, vel = 1;
    if (ST.demo) {
      cur = ST.demoT; dur = DEMO_DURACAO; tocando = ST.demoPlay; vel = ST.demoVel;
    } else if (ST.ytId) {
      cur = ST.ytTempo;
      dur = ST.ytDur || (ST.cues.length ? ST.cues[ST.cues.length - 1].fim : 0);
      tocando = ST.ytTocando; mudo = ST.ytMuted; vel = ST.ytVel;
    } else if (ST.audioFich) {
      const a = $('#vid-audio-player');
      if (a) { cur = a.currentTime || 0; dur = a.duration || 0; tocando = !a.paused; mudo = a.muted; vel = a.playbackRate || 1; }
    } else {
      const v = $('#vid-player');
      if (v) { cur = v.currentTime || 0; dur = v.duration || 0; tocando = !v.paused; mudo = v.muted; vel = v.playbackRate || 1; }
    }

    if (prog && dur > 0) prog.value = String(Math.round(Math.max(0, Math.min(1, cur / dur)) * 1000));
    if (tempo) tempo.textContent = fmtTempo(cur) + (dur > 0 ? ' / ' + fmtTempo(dur) : '');
    if (playBt) {
      playBt.textContent = tocando ? '⏸' : '▶';
      playBt.setAttribute('aria-label', tocando ? 'Pausar vídeo' : 'Reproduzir vídeo');
    }
    if (muteBt) muteBt.textContent = mudo ? '🔇' : '🔊';
    if (velBt) velBt.textContent = String(vel).replace('.', ',') + '×';
  }

  function mostrarPoster(mostrar, thumb, titulo, info) {
    const p = $('#vid-poster');
    if (!p) return;
    p.hidden = !mostrar;
    if (!mostrar) return;
    const img = $('#vid-poster-img');
    const tit = $('#vid-poster-tit');
    const badge = $('#vid-poster-badge');
    if (img && thumb) img.src = thumb;
    if (tit) tit.textContent = titulo || '';
    if (badge) badge.textContent = info || '';
  }

  async function carregarLink(urlForcada, tituloForcado, resumoForcado) {
    const inp = $('#vid-yt-url');
    const url = (urlForcada || (inp ? inp.value.trim() : '')).trim();
    if (!url) { setStatus('Cola um link do YouTube ou endereço directo de vídeo/áudio (.mp4, .webm, .mp3).', true); return; }
    if (inp && urlForcada) inp.value = urlForcada;

    const idLocal = extrairYtId(url);
    if (idLocal) {
      await carregarYoutube(url, tituloForcado, resumoForcado);
      return;
    }

    if (/^https?:\/\//i.test(url)) {
      limparMidiaInterna();
      ST.urlDireta = url;
      const ehAudio = /\.(mp3|wav|ogg|opus|m4a|aac|flac)(?:\?|$)/i.test(url);
      ST.videoNome = tituloForcado || url.split('/').pop().split('?')[0] || 'Vídeo por link';
      const drop = $('#vid-dropzone');
      const palco = $('#vid-cinema-palco');
      const player = $('#vid-player');
      const audioBox = $('#vid-audio-box');
      const audioPlayer = $('#vid-audio-player');
      const nome = $('#vid-nome');
      const limparBtn = $('#vid-limpar');
      if (drop) drop.hidden = true;
      if (palco) palco.hidden = false;
      if (limparBtn) limparBtn.hidden = false;
      if (nome) nome.textContent = ST.videoNome;
      mostrarPoster(false);

      if (ehAudio && audioBox && audioPlayer) {
        audioBox.hidden = false;
        audioPlayer.src = url;
      } else if (player) {
        player.hidden = false;
        player.controls = false;
        player.src = url;
        player.load();
        player.addEventListener('loadeddata', () => {
          try {
            if (!player.videoWidth || !player.videoHeight) return;
            const fc = document.createElement('canvas');
            fc.width = 320; fc.height = 180;
            fc.getContext('2d').drawImage(player, 0, 0, 320, 180);
            atualizarThumbAtual(fc.toDataURL('image/jpeg', 0.8));
          } catch (e) { /* CORS */ }
        }, { once: true });
      }
      await montarAvatarNoOverlay();
      if (resumoForcado) {
        ST.cues = cuesDeResumo(resumoForcado);
        pintarListaFalas();
        irParaFala(0);
      } else {
        pintarListaFalas();
        setStatus('Link carregado no leitor Viva Surdo! Cola texto/legendas ou liga o Microfone para sinalizar.');
      }
      iniciarLoop();
      return;
    }

    setStatus('Link inválido. Cola um link do YouTube ou endereço http(s) de vídeo/áudio.', true);
  }

  async function carregarYoutube(urlForcada, tituloForcado, resumoForcado) {
    const inp = $('#vid-yt-url');
    const url = urlForcada || (inp ? inp.value.trim() : '');
    if (!url) { setStatus('Cola um link ou ID do YouTube primeiro.', true); return; }
    if (inp && urlForcada) inp.value = urlForcada;

    const idLocal = extrairYtId(url);
    if (!idLocal) {
      setStatus('Link do YouTube inválido. Cola o endereço completo ou o ID de 11 caracteres.', true);
      return;
    }

    limparMidiaInterna();
    const seq = ST.cargaSeq;
    ST.ytId = idLocal;
    ST.ytTempo = 0;
    ST.ytDur = 0;
    ST.ytTocando = false;
    ST.ytVel = 1;
    ST.ytMuted = false;
    ST.ytPronto = false;
    ST.videoNome = tituloForcado || ('YouTube · ' + idLocal);

    const drop = $('#vid-dropzone');
    const palco = $('#vid-cinema-palco');
    const ytBox = $('#vid-yt-box');
    const ytFrame = $('#vid-yt-frame');
    const player = $('#vid-player');
    const demoBox = $('#vid-demo-box');
    const audioBox = $('#vid-audio-box');
    const nome = $('#vid-nome');
    const limparBtn = $('#vid-limpar');

    if (drop) drop.hidden = true;
    if (palco) palco.hidden = false;
    if (player) player.hidden = true;
    if (demoBox) demoBox.hidden = true;
    if (audioBox) audioBox.hidden = true;
    if (ytBox) ytBox.hidden = false;
    if (limparBtn) limparBtn.hidden = false;
    if (nome) nome.textContent = ST.videoNome;

    const thumbUrl = 'https://i.ytimg.com/vi/' + encodeURIComponent(idLocal) + '/hqdefault.jpg';
    mostrarPoster(true, thumbUrl, ST.videoNome, 'A procurar transcrição…');
    atualizarThumbAtual(thumbUrl);
    $$('[data-vid-preset]').forEach(el => el.classList.toggle('on', el.dataset.vidPreset === 'yt:' + idLocal));

    if (ytFrame) {
      ytFrame.onload = () => iniciarHandshakeYt();
      ytFrame.src = 'https://www.youtube.com/embed/' + encodeURIComponent(idLocal) +
        '?controls=1&modestbranding=1&rel=0&playsinline=1&enablejsapi=1&origin=' +
        encodeURIComponent(location.origin);
    }

    setStatus('A carregar o vídeo e a extrair transcrição automática…');
    const bt = $('#vid-yt-btn');
    if (bt) bt.disabled = true;

    await montarAvatarNoOverlay();
    if (!ST.ativo || seq !== ST.cargaSeq) return;

    try {
      const r = await fetch('api/youtube?v=' + encodeURIComponent(url));
      if (!ST.ativo || seq !== ST.cargaSeq) return;
      const d = await r.json();
      if (!ST.ativo || seq !== ST.cargaSeq) return;
      if (d && d.title && !tituloForcado) {
        ST.videoNome = d.title;
        if (nome) nome.textContent = ST.videoNome;
      }
      if (d && d.duration) ST.ytDur = Number(d.duration) || 0;
      const fallbackResumo = (!d || !d.ok) && resumoForcado ? cuesDeResumo(resumoForcado) : [];
      ST.legendaNome = (d && d.ok) ? ('Transcrição (' + (d.lang || 'pt') + ')') : (fallbackResumo.length ? 'Guia da aula' : '');
      ST.cues = (d && d.ok && Array.isArray(d.cues)) ? d.cues.slice(0, MAX_FALAS) : fallbackResumo;

      pintarListaFalas();
      if (d && d.ok && ST.cues.length) {
        mostrarPoster(!ST.ytTocando, thumbUrl, ST.videoNome, 'Transcrição ' + (d.lang || 'PT').toUpperCase() + ' · ' + ST.cues.length + ' falas');
        setStatus('Transcrição extraída (' + ST.cues.length + ' falas · ' + (d.lang || 'pt') + '). Carrega em ▶ Assistir.');
        irParaFala(0);
      } else if (fallbackResumo.length) {
        mostrarPoster(!ST.ytTocando, thumbUrl, ST.videoNome, 'Guia de estudo · ' + fallbackResumo.length + ' blocos');
        setStatus('Guia de estudo carregado (' + fallbackResumo.length + ' blocos). Podes também ligar o Microfone ou colar texto.');
        irParaFala(0);
      } else {
        mostrarPoster(!ST.ytTocando, thumbUrl, ST.videoNome, 'Sem legendas públicas · usa Microfone ou Colar texto');
        setStatus(((d && d.motivo) || 'Sem legendas públicas.') + ' Liga o «Microfone» ou cola texto em «Colar transcrição».', true);
        prepararCueNoOverlay(null);
      }
    } catch (e) {
      if (!ST.ativo || seq !== ST.cargaSeq) return;
      const fallbackResumo = resumoForcado ? cuesDeResumo(resumoForcado) : [];
      ST.cues = fallbackResumo;
      pintarListaFalas();
      if (fallbackResumo.length) {
        mostrarPoster(!ST.ytTocando, thumbUrl, ST.videoNome, 'Guia de estudo · ' + fallbackResumo.length + ' blocos');
        setStatus('Vídeo pronto com guia de estudo (' + fallbackResumo.length + ' blocos).');
        irParaFala(0);
      } else {
        mostrarPoster(!ST.ytTocando, thumbUrl, ST.videoNome, 'Pronto a reproduzir');
        setStatus('Vídeo pronto. Usa «Microfone» ou cola um texto para sinalizar.', true);
        prepararCueNoOverlay(null);
      }
    } finally {
      if (bt) bt.disabled = false;
    }
    atualizarBarraCinema();
    iniciarLoop();
  }

  function onYoutubeMessage(ev) {
    if (!ST.ativo || !ST.ytId) return;
    if (typeof ev.data !== 'string' || !ev.origin.includes('youtube.com')) return;
    try {
      const msg = JSON.parse(ev.data);
      if (msg.event === 'onReady') ST.ytPronto = true;
      if (msg.event === 'infoDelivery' && msg.info) {
        ST.ytPronto = true;
        if (typeof msg.info.currentTime === 'number') ST.ytTempo = msg.info.currentTime;
        if (typeof msg.info.duration === 'number' && msg.info.duration > 0) ST.ytDur = msg.info.duration;
        if (typeof msg.info.muted === 'boolean') ST.ytMuted = msg.info.muted;
        if (typeof msg.info.playbackRate === 'number') ST.ytVel = msg.info.playbackRate;
        if (typeof msg.info.playerState === 'number') {
          ST.ytTocando = msg.info.playerState === 1;
          if (ST.ytTocando) mostrarPoster(false);
        }
      } else if (msg.event === 'onStateChange') {
        ST.ytPronto = true;
        ST.ytTocando = msg.info === 1;
        if (ST.ytTocando) mostrarPoster(false);
      } else if (msg.event === 'onError') {
        ST.ytTocando = false;
        const thumbUrl = 'https://i.ytimg.com/vi/' + encodeURIComponent(ST.ytId) + '/hqdefault.jpg';
        mostrarPoster(true, thumbUrl, ST.videoNome, 'Embed bloqueado pelo autor — usa link directo ou ficheiro');
        setStatus('Este vídeo bloqueou a reprodução incorporada (erro YouTube ' + msg.info + '). A transcrição continua disponível ou cola um link directo.', true);
      }
    } catch (e) { /* ignora */ }
  }

  async function capturarEcraAoVivo() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setStatus('Este browser não suporta captura de ecrã (usa Chrome, Edge ou Firefox no computador).', true);
      return;
    }
    limparMidiaInterna();
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      ST.ecraStream = stream;
      ST.videoNome = 'Captura ao vivo do ecrã';
      const drop = $('#vid-dropzone');
      const palco = $('#vid-cinema-palco');
      const player = $('#vid-player');
      const nome = $('#vid-nome');
      const limparBtn = $('#vid-limpar');
      if (drop) drop.hidden = true;
      if (palco) palco.hidden = false;
      if (limparBtn) limparBtn.hidden = false;
      if (nome) nome.textContent = ST.videoNome;
      if (player) {
        player.hidden = false;
        player.muted = true;
        player.srcObject = stream;
        await player.play().catch(() => {});
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (ST.ecraStream === stream) limparTudo();
      });
      await montarAvatarNoOverlay();
      iniciarLoop();
      setStatus('Ecrã capturado! Liga «Scan de texto no vídeo» (para legendas visíveis) ou «Ouvir áudio pelo microfone».');
    } catch (e) {
      setStatus('Captura de ecrã cancelada.', true);
    }
  }

  function pararScan() {
    ST.scanAtivo = false;
    clearInterval(ST.scanTimer);
    ST.scanTimer = 0;
    const bt = $('#vid-scan-btn');
    if (bt) { bt.classList.remove('on'); bt.setAttribute('aria-pressed', 'false'); bt.textContent = 'Scan de texto no vídeo'; }
  }

  function alternarScan() {
    if (ST.scanAtivo) {
      pararScan();
      setStatus('Scan de texto no vídeo desligado.');
      return;
    }
    const v = $('#vid-player');
    if (!v || v.hidden || (!v.src && !v.srcObject)) {
      setStatus('Abre primeiro um vídeo ou captura de ecrã para fazer scan das legendas na imagem.', true);
      return;
    }
    ST.scanAtivo = true;
    ST.scanUltTexto = '';
    ST.scanHash = 0;
    const bt = $('#vid-scan-btn');
    if (bt) { bt.classList.add('on'); bt.setAttribute('aria-pressed', 'true'); bt.textContent = '⏹ Parar scan'; }
    setStatus('Scan activo: a ler legendas visíveis na parte inferior do vídeo…');

    const c = document.createElement('canvas');
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ST.scanTimer = setInterval(async () => {
      if (!ST.scanAtivo || ST.scanBusy) return;
      if (!v.videoWidth || !v.videoHeight) return;
      ST.scanBusy = true;
      try {
        const w = 640, h = 150;
        c.width = w; c.height = h;
        const sy = Math.round(v.videoHeight * 0.74);
        const sh = v.videoHeight - sy;
        ctx.drawImage(v, 0, sy, v.videoWidth, sh, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h).data;
        let soma = 0;
        for (let i = 0; i < imgData.length; i += 64) soma += imgData[i];
        if (Math.abs(soma - ST.scanHash) < 2500) return;
        ST.scanHash = soma;

        let texto = '';
        if ('TextDetector' in global) {
          try {
            const det = new global.TextDetector();
            const blocos = await det.detect(c);
            texto = blocos.map(b => b.rawValue || '').join(' ').replace(/\s+/g, ' ').trim();
          } catch (e) { texto = ''; }
        }
        if (!texto) {
          const r = await fetch('api/ocr', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ imagem: c.toDataURL('image/jpeg', 0.65) }),
          });
          if (r.ok) {
            const d = await r.json();
            if (d && d.ok && d.texto) texto = d.texto;
          } else if (r.status === 503 && !('TextDetector' in global)) {
            pararScan();
            setStatus('Scan OCR de imagem requer TextDetector no Chrome ou chave no servidor. Usa «Ouvir áudio pelo microfone» ou carrega um .srt.', true);
            return;
          }
        }
        if (texto && texto !== ST.scanUltTexto && texto.length >= 2) {
          ST.scanUltTexto = texto;
          const t = tempoAtual();
          const cue = { ini: t, fim: t + 3.5, texto };
          ST.cues.push(cue);
          ST.atual = ST.cues.length - 1;
          ST.cueSig = ST.atual + ':' + texto;
          prepararCueNoOverlay(cue);
          pintarListaFalas();
        }
      } catch (e) { /* ignora erro pontual */ } finally {
        ST.scanBusy = false;
      }
    }, 1200);
  }

  /* ---------------- Loop Principal ---------------- */
  function loopPrincipal(ts) {
    if (!ST.ativo) { ST.raf = 0; return; }
    const dt = ST.lastTs ? Math.min(0.08, (ts - ST.lastTs) / 1000) : 0.016;
    ST.lastTs = ts;

    if (ST.ytId && ST.ytTocando) {
      ST.ytTempo += dt * (ST.ytVel || 1);
    }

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

    if (ST.cues.length && !ST.sinalPausado) {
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
      if (cue) desenharFrameOverlay(cue, seg);
    }

    atualizarBarraCinema();
    if (ST.gravando) desenharComposicao();

    ST.raf = requestAnimationFrame(loopPrincipal);
  }

  function iniciarLoop() {
    if (!ST.raf) { ST.lastTs = 0; ST.raf = requestAnimationFrame(loopPrincipal); }
  }

  /* ---------------- Lista de Falas ---------------- */
  function pintarListaFalas() {
    const lista = $('#vid-cues');
    const conta = $('#vid-contas');
    const expTxt = $('#vid-exportar');
    const expSrt = $('#vid-exportar-srt');
    const prev = $('#vid-prev');
    const next = $('#vid-next');
    const wavBtn = $('#vid-extrair-audio');
    const recBtn = $('#vid-gravar-boneco');
    const trBtn = $('#vid-transcrever-btn');
    if (!lista) return;

    if (expTxt) expTxt.disabled = !ST.cues.length;
    if (expSrt) expSrt.disabled = !ST.cues.length;
    if (prev) prev.disabled = !ST.cues.length;
    if (next) next.disabled = !ST.cues.length;
    if (wavBtn) wavBtn.disabled = !ST.video;
    if (recBtn) recBtn.disabled = !ST.video && !ST.demo && !ST.ecraStream;
    if (trBtn) trBtn.disabled = !ST.video && !ST.audioFich;

    if (!ST.cues.length) {
      lista.innerHTML = '<li class="vid-vazio">Ainda sem falas. Escolhe um filme/áudio, cola um link do YouTube ou experimenta o filme de exemplo.</li>';
      if (conta) conta.textContent = '0 falas';
      return;
    }

    const q = ST.filtro.trim().toLowerCase();
    const filtradas = ST.cues.map((c, i) => ({ c, i })).filter(x => !q || x.c.texto.toLowerCase().includes(q));
    if (conta) conta.textContent = q ? filtradas.length + ' de ' + ST.cues.length + ' falas' : ST.cues.length + ' falas';
    if (!filtradas.length) {
      lista.innerHTML = '<li class="vid-vazio">Nenhuma fala corresponde à pesquisa.</li>';
      return;
    }

    let janela = filtradas;
    if (!q && filtradas.length > 60) {
      const a = Math.max(0, (ST.atual < 0 ? 0 : ST.atual) - 6);
      janela = filtradas.slice(a, a + 60);
    } else if (filtradas.length > 80) janela = filtradas.slice(0, 80);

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
    } else if (ST.ytId) {
      const f = $('#vid-yt-frame');
      if (f && f.contentWindow) {
        f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [cue.ini, true] }), '*');
      }
      ST.ytTempo = cue.ini + 0.05;
    } else if (ST.audioFich) {
      const a = $('#vid-audio-player');
      if (a && a.src) try { a.currentTime = Math.max(0, cue.ini + ST.offset + 0.03); } catch (e) { /* ok */ }
    } else {
      const v = $('#vid-player');
      if (v && v.src) try { v.currentTime = Math.max(0, cue.ini + ST.offset + 0.03); } catch (e) { /* ok */ }
    }
    prepararCueNoOverlay(cue);
    desenharFrameOverlay(cue, tempoAtual());
    pintarListaFalas();
  }

  /* ---------------- Ficheiros ---------------- */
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
        ST.atual = -1; ST.cueSig = '';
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
    const audio = !video ? (ficheiros.find(f => AUDIO_EXT.includes(extDe(f.name))) || null) : null;
    const legendas = ficheiros.filter(f => SUB_EXT.includes(extDe(f.name)));
    if (!video && !audio && !legendas.length) {
      setStatus('Escolhe um vídeo, áudio (ex.: WhatsApp .ogg/.mp3) ou legendas (.srt, .vtt, .ass).', true);
      return;
    }
    const melhorLeg = legendas.length
      ? legendas.slice().sort((a, b) => pontuarLegenda(b, video || audio || ST.video) - pontuarLegenda(a, video || audio || ST.video))[0]
      : null;

    if (!video && !audio && melhorLeg && (ST.video || ST.audioFich || ST.ytId || ST.ecraStream)) {
      await carregarLegendaSozinha(melhorLeg);
      return;
    }
    await carregarMidia(video, audio, melhorLeg);
  }

  async function carregarLegendaSozinha(legenda) {
    setStatus('A carregar legendas…');
    ST.legenda = legenda; ST.legendaNome = legenda.name;
    let cues = [];
    try { cues = parseLegendas(descodificarTexto(await legenda.arrayBuffer())); } catch (e) { cues = []; }
    if (!cues.length) { setStatus('O ficheiro de legendas não tem falas com tempo legíveis.', true); return; }
    ST.cues = cues.slice(0, MAX_FALAS);
    ST.atual = -1; ST.cueSig = '';
    setStatus('Legendas carregadas (' + legenda.name + '): ' + ST.cues.length + ' falas.');
    pintarListaFalas();
    irParaFala(0);
  }

  function limparMidiaInterna() {
    ST.cargaSeq++;
    pararDemo();
    pararMic();
    pararScan();
    pararGravacaoVideo();
    clearInterval(ST.ytPingTimer); ST.ytPingTimer = 0;
    if (ST.limparTrack) { ST.limparTrack(); ST.limparTrack = null; }
    if (ST.ecraStream) {
      ST.ecraStream.getTracks().forEach(t => t.stop());
      ST.ecraStream = null;
    }
    if (ST.url) { try { URL.revokeObjectURL(ST.url); } catch (e) { /* ok */ } ST.url = ''; }
    const p = $('#vid-player');
    if (p) { try { p.pause(); } catch (e) { /* ok */ } p.srcObject = null; p.removeAttribute('src'); p.hidden = true; }
    const a = $('#vid-audio-player');
    if (a) { try { a.pause(); } catch (e) { /* ok */ } a.removeAttribute('src'); }
    const ab = $('#vid-audio-box');
    if (ab) ab.hidden = true;
    const yt = $('#vid-yt-box');
    if (yt) yt.hidden = true;
    const ytf = $('#vid-yt-frame');
    if (ytf) ytf.src = 'about:blank';
    mostrarPoster(false);
    ST.ytId = ''; ST.ytTempo = 0; ST.ytDur = 0; ST.ytTocando = false; ST.ytPronto = false; ST.urlDireta = '';
    ST.video = null; ST.audioFich = null; ST.legenda = null;
    ST.cues = []; ST.atual = -1; ST.cueSig = '';
  }

  async function carregarMidia(video, audio, legenda) {
    limparMidiaInterna();
    ST.video = video;
    ST.audioFich = audio;
    ST.legenda = legenda;
    ST.videoNome = video ? video.name : (audio ? audio.name : '');
    ST.legendaNome = legenda ? legenda.name : '';

    const drop = $('#vid-dropzone');
    const palco = $('#vid-cinema-palco');
    const player = $('#vid-player');
    const demoBox = $('#vid-demo-box');
    const audioBox = $('#vid-audio-box');
    const audioPlayer = $('#vid-audio-player');
    const audioNome = $('#vid-audio-nome');
    const nome = $('#vid-nome');
    const limparBtn = $('#vid-limpar');

    if (drop) drop.hidden = true;
    if (palco) palco.hidden = false;
    if (demoBox) demoBox.hidden = true;
    if (limparBtn) limparBtn.hidden = false;
    if (nome) {
      const midia = video || audio;
      nome.textContent = midia ? midia.name + ' · ' + fmtTamanho(midia.size) : ('Só legendas · ' + legenda.name);
    }

    if (video && player) {
      ST.url = URL.createObjectURL(video);
      player.muted = false;
      player.src = ST.url;
      player.hidden = false;
      player.load();
      atualizarThumbAtual('');
      player.addEventListener('loadeddata', () => {
        try {
          if (!player.videoWidth || !player.videoHeight) return;
          const fc = document.createElement('canvas');
          fc.width = 320; fc.height = 180;
          fc.getContext('2d').drawImage(player, 0, 0, 320, 180);
          atualizarThumbAtual(fc.toDataURL('image/jpeg', 0.8));
        } catch (e) { /* sem frame */ }
      }, { once: true });
    } else if (audio && audioBox && audioPlayer) {
      ST.url = URL.createObjectURL(audio);
      audioPlayer.src = ST.url;
      audioBox.hidden = false;
      atualizarThumbAtual('');
      if (audioNome) audioNome.textContent = audio.name;
    }

    setStatus('A preparar leitor e overlay 3D…');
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
          setStatus('O filme tem faixa de legendas (' + leg.map(p => p.codec).join(', ') + '). Adiciona um .srt/.vtt ou usa «Scan de texto».');
        } else if (info.tipo === 'mp4') {
          setStatus('Este MP4/MOV não traz legendas. Podes extrair áudio (.wav), ligar o microfone ou activar «Scan de texto no vídeo».');
        }
      } catch (e) {
        setStatus('Não foi possível inspeccionar o vídeo. Adiciona .srt/.vtt ou usa o microfone.', true);
      }
    }

    if (video && player && !cues.length) lerTextTracks(player);

    ST.cues = cues.slice(0, MAX_FALAS);
    if (ST.cues.length) {
      if (legenda) setStatus('Legendas prontas (' + legenda.name + '): ' + ST.cues.length + ' falas.');
      pintarListaFalas();
      irParaFala(0);
    } else {
      if (audio) setStatus('Áudio carregado! Reproduz em altifalante e carrega em «Ouvir áudio pelo microfone» para traduzir em sinais.');
      else if (!ST.statusMsg) setStatus('Sem legendas detectadas. Carrega .srt/.vtt, usa «Scan de texto» ou «Ouvir áudio pelo microfone».');
      pintarListaFalas();
      prepararCueNoOverlay(null);
    }
    iniciarLoop();
  }

  async function iniciarDemo(tipo, pausado) {
    limparMidiaInterna();
    DEMO_TIPO = tipo === 'billy' ? 'billy' : 'basico';
    DEMO_CENAS = DEMO_TIPO === 'billy' ? DEMO_BILLY : DEMO_BASICO;
    DEMO_DURACAO = DEMO_TIPO === 'billy' ? 38.4 : 26.2;

    ST.demo = true;
    ST.demoPlay = !pausado;
    ST.demoT = 0.4;
    ST.videoNome = DEMO_TIPO === 'billy'
      ? 'Billy Graham — Fé, Esperança e Paz'
      : 'Vídeo Básico — Dia a dia em Angola';
    ST.legendaNome = DEMO_TIPO + '.srt';
    ST.cues = DEMO_CENAS.map(c => ({ ini: c.ini, fim: c.fim, texto: c.texto }));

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
    if (nome) nome.textContent = ST.videoNome + ' · ' + ST.cues.length + ' falas';
    if (btPlay) btPlay.textContent = ST.demoPlay ? '⏸ Pausar' : '▶ Reproduzir';

    desenharCanvasDemo(ST.demoT);
    atualizarThumbAtual(gerarFrameThumb(
      'demo-' + DEMO_TIPO,
      DEMO_TIPO === 'billy' ? 'Billy Graham — Fé e Esperança' : 'Vídeo Básico — Dia a dia',
      DEMO_TIPO === 'billy' ? '#1E1B4B' : '#0F294A',
      DEMO_TIPO === 'billy' ? '#4C1D95' : '#1D5CD6',
      DEMO_TIPO === 'billy' ? 'PREGAÇÃO · 0 MB' : 'LGA BÁSICO · 0 MB'
    ));
    $$('[data-vid-preset]').forEach(el => el.classList.toggle('on', el.dataset.vidPreset === 'demo:' + DEMO_TIPO));
    setStatus('A reproduzir «' + ST.videoNome + '» com intérprete 3D.');
    await montarAvatarNoOverlay();
    pintarListaFalas();
    irParaFala(0);
    iniciarLoop();
  }

  function pararDemo() { ST.demo = false; ST.demoPlay = false; ST.demoT = 0; }

  function limparTudo() {
    limparMidiaInterna();
    ST.videoNome = ''; ST.legendaNome = '';
    ST.beats = []; ST.passos = []; ST.poses = null; ST.svgBeats = [];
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
    setStatus('Escolhe um filme/áudio, cola um link do YouTube, captura o ecrã ou experimenta o filme de exemplo.');
    pintarListaFalas();
  }

  /* ---------------- Microfone sobre filme/áudio ---------------- */
  function pararMic() {
    ST.micAtivo = false;
    if (global.AO_VIVO && global.AO_VIVO.ligado()) global.AO_VIVO.parar();
    const bt = $('#vid-mic');
    if (bt) { bt.setAttribute('aria-pressed', 'false'); bt.classList.remove('ativo'); bt.textContent = 'Ouvir áudio pelo microfone'; }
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
        const cc = $('#vid-cc'), ccTxt = $('#vid-cc-txt');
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
        if (fatal) { pararMic(); setStatus('Não foi possível aceder ao microfone (' + erro + ').', true); }
      },
    });
    if (ok) {
      ST.micAtivo = true;
      const bt = $('#vid-mic');
      if (bt) { bt.setAttribute('aria-pressed', 'true'); bt.classList.add('ativo'); bt.textContent = 'Parar microfone'; }
      setStatus('Microfone ligado: aproxima do som do filme ou áudio do WhatsApp para sinalizar ao vivo.');
    }
  }

  /* ---------------- Montar Avatar no Overlay ---------------- */
  async function montarAvatarNoOverlay() {
    const palco = $('#vid-ov-palco');
    if (!palco) return;
    const b = bridge();
    const a11y = b.getA11y ? b.getA11y() : null;
    if (a11y && a11y.modoLeve) {
      desenharFallbackSvg(-1);
      return;
    }
    if (global.garantirMotor3D) {
      try { await global.garantirMotor3D(); } catch (e) { /* cai para SVG */ }
    }
    if (!(global.AVATAR && global.SINAL3D)) { desenharFallbackSvg(-1); return; }
    try {
      await global.AVATAR.init(palco, { progresso: b.espera3d });
      if (!ST.ativo) { if (b.devolverAvatar) b.devolverAvatar(); return; }
      const esp = palco.querySelector('.vid-ov-espera');
      if (esp) esp.remove();
      global.AVATAR.enquadrar('peito', 1.08);
    } catch (e) { desenharFallbackSvg(-1); }
  }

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
      ov.style.left = ''; ov.style.top = ''; ov.style.right = ''; ov.style.bottom = '';
    } else {
      ov.style.left = ST.dragX + 'px'; ov.style.top = ST.dragY + 'px';
      ov.style.right = 'auto'; ov.style.bottom = 'auto';
    }
    $$('[data-vid-pos]').forEach(b => b.classList.toggle('on', b.dataset.vidPos === ST.pos));
    $$('[data-vid-tam]').forEach(b => b.classList.toggle('on', b.dataset.vidTam === ST.tam));
    const ccBtn = $('#vid-cc-toggle');
    if (ccBtn) { ccBtn.classList.toggle('on', ST.mostrarCC); ccBtn.setAttribute('aria-pressed', String(ST.mostrarCC)); }
    const cc = $('#vid-cc');
    if (cc) cc.hidden = !ST.mostrarCC || !ST.cues.length;
    const syncLbl = $('#vid-sync-val');
    if (syncLbl) syncLbl.textContent = (ST.offset >= 0 ? '+' : '') + ST.offset.toFixed(1).replace('.', ',') + 's';
  }

  function ligarArrastoOverlay() {
    const handle = $('#vid-ov-drag'), ov = $('#vid-overlay'), cinema = $('#vid-cinema-palco');
    if (!handle || !ov || !cinema) return;
    let arrastando = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || ST.pos === 'lado') return;
      arrastando = true;
      handle.setPointerCapture(e.pointerId);
      const cr = cinema.getBoundingClientRect(), or = ov.getBoundingClientRect();
      startX = e.clientX; startY = e.clientY;
      origLeft = or.left - cr.left; origTop = or.top - cr.top;
      ov.classList.add('arrastando');
    });
    handle.addEventListener('pointermove', (e) => {
      if (!arrastando) return;
      const cr = cinema.getBoundingClientRect(), or = ov.getBoundingClientRect();
      ST.dragX = Math.round(Math.max(8, Math.min(cr.width - or.width - 8, origLeft + (e.clientX - startX))));
      ST.dragY = Math.round(Math.max(8, Math.min(cr.height - or.height - 8, origTop + (e.clientY - startY))));
      ov.style.left = ST.dragX + 'px'; ov.style.top = ST.dragY + 'px';
      ov.style.right = 'auto'; ov.style.bottom = 'auto';
    });
    const soltar = () => { if (arrastando) { arrastando = false; ov.classList.remove('arrastando'); } };
    handle.addEventListener('pointerup', soltar);
    handle.addEventListener('pointercancel', soltar);
  }

  /* ---------------- Vista HTML ---------------- */
  function vista() {
    carregarPrefs();
    const bibHtml = bibliotecaVideos().map(v => `
      <button type="button" class="vid-bib-card" data-vid-preset="${esc(v.preset)}" data-vid-titulo="${esc(v.titulo)}" data-vid-resumo="${esc(v.resumo)}">
        <div class="vid-bib-capa">
          <img src="${v.thumb}" alt="" loading="lazy">
          <span class="vid-bib-dur">${esc(v.dur)}</span>
        </div>
        <div class="vid-bib-info">
          <span class="vid-bib-tag">${esc(v.tag)}</span>
          <strong>${esc(v.titulo)}</strong>
          <small>${esc(v.sub)}</small>
        </div>
      </button>
    `).join('');

    return `
    <section class="entrada vid-topo-sec">
      <p class="kicker">Vídeos, Filmes, YouTube &amp; Áudios · Intérprete 3D</p>
      <h1>Assiste a vídeos, pregações e filmes com o boneco 3D.</h1>
      <p class="sub">Escolhe um vídeo abaixo, cola qualquer link do YouTube, abre um ficheiro MP4/MOV ou áudio do WhatsApp, ou captura o ecrã ao vivo.</p>
    </section>

    <div class="vid-cinema-palco pos-lado" id="vid-cinema-palco" hidden>
      <div class="vid-tela">
        <div class="vid-tela-area">
          <video id="vid-player" class="vid-player" playsinline preload="metadata" hidden aria-label="Leitor de vídeo"></video>
          <div class="vid-yt-box" id="vid-yt-box" hidden>
            <iframe id="vid-yt-frame" class="vid-yt-frame" title="Vídeo do YouTube" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
          </div>
          <div class="vid-audio-box" id="vid-audio-box" hidden>
            <p class="vid-audio-nome" id="vid-audio-nome">Nota de áudio</p>
            <audio id="vid-audio-player" controls aria-label="Leitor de áudio"></audio>
          </div>
          <div class="vid-demo-box" id="vid-demo-box" hidden>
            <canvas id="vid-demo-canvas" width="960" height="540" aria-label="Cena de vídeo de exemplo"></canvas>
          </div>
          <div class="vid-poster" id="vid-poster" hidden>
            <img class="vid-poster-img" id="vid-poster-img" alt="">
            <div class="vid-poster-veu">
              <span class="vid-poster-badge" id="vid-poster-badge">Pronto a reproduzir</span>
              <strong class="vid-poster-tit" id="vid-poster-tit"></strong>
              <button type="button" class="vid-poster-play" id="vid-poster-play">▶ Assistir com Sinais</button>
            </div>
          </div>
          <div class="vid-cc" id="vid-cc" hidden>
            <p class="vid-cc-txt" id="vid-cc-txt"></p>
            <div class="vid-cc-chips" id="vid-cc-chips" aria-label="Sinais da fala"></div>
          </div>
          <button class="vid-reabrir-ov" id="vid-reabrir-ov" type="button" hidden>Mostrar sinalizadora (O)</button>
        </div>
        <div class="vid-ctrl-bar" id="vid-ctrl-bar" aria-label="Controlos do leitor Viva Surdo">
          <button type="button" class="vid-ctrl-btn primario" id="vid-ctrl-play" aria-label="Reproduzir vídeo">▶</button>
          <button type="button" class="vid-ctrl-btn" id="vid-ctrl-recuar" title="Recuar 10s">−10s</button>
          <button type="button" class="vid-ctrl-btn" id="vid-ctrl-avancar" title="Avançar 10s">+10s</button>
          <input type="range" class="vid-ctrl-prog" id="vid-ctrl-prog" min="0" max="1000" value="0" aria-label="Progresso do vídeo">
          <span class="vid-ctrl-tempo" id="vid-ctrl-tempo">0:00</span>
          <button type="button" class="vid-ctrl-btn" id="vid-ctrl-mute" aria-label="Silenciar áudio">🔊</button>
          <button type="button" class="vid-ctrl-btn" id="vid-ctrl-vel" title="Velocidade do vídeo">1×</button>
          <button type="button" class="vid-ctrl-btn" id="vid-ctrl-fs" aria-label="Ecrã inteiro">⛶</button>
        </div>
      </div>

      <aside class="vid-overlay tam-m" id="vid-overlay" aria-label="Janela da sinalizadora 3D">
        <div class="vid-ov-cabeca" id="vid-ov-drag" title="Arrasta para mover a janela">
          <span class="vid-ov-titulo">kuzayIA Signer · 3D</span>
          <span class="vid-ov-palavra" id="vid-ov-palavra">Em repouso</span>
          <button class="vid-ov-fechar" id="vid-ov-ocultar" type="button" aria-label="Ocultar janela da sinalizadora" title="Ocultar (O)">×</button>
        </div>
        <div class="vid-ov-palco" id="vid-ov-palco">
          <p class="vid-ov-espera">A preparar sinalizadora 3D…</p>
        </div>
        <div class="vid-ov-barra" aria-label="Controlos do sinalizador">
          <span class="vid-ov-glosa" id="vid-ov-glosa">—</span>
          <div class="vid-ov-acoes">
            <button type="button" class="vid-ov-mini" id="vid-ov-repetir" title="Repetir frase atual">↻</button>
            <button type="button" class="vid-ov-mini" id="vid-ov-vel" title="Velocidade dos sinais">1,35×</button>
            <button type="button" class="vid-ov-mini" id="vid-ov-pausa" title="Pausar/retomar sinais">⏸</button>
          </div>
        </div>
      </aside>
    </div>

    <div class="vid-dropzone" id="vid-dropzone" hidden>
      <div class="vid-drop-ico" aria-hidden="true">🎬</div>
      <h2>Arrasta um vídeo, filme ou áudio do WhatsApp para aqui</h2>
      <p>Suporta <strong>MP4, MOV, WebM</strong>, áudios <strong>.ogg/.opus/.mp3/.wav</strong>, legendas <strong>.srt/.vtt/.ass</strong> e links do <strong>YouTube</strong>.</p>
      <div class="vid-drop-acoes">
        <button class="bt primario" id="vid-demo-btn-2" type="button">Vídeo Básico em LGA (0 MB)</button>
        <button class="bt" id="vid-billy-btn-2" type="button">Pregação Billy Graham (0 MB)</button>
      </div>
    </div>

    <p class="recado vid-estado" id="vid-estado" role="status">A carregar leitor de vídeo e intérprete 3D…</p>

    <section class="vid-barra" aria-label="Controlos rápidos do leitor">
      <div class="vid-barra-grupo vid-atual-meta">
        <img class="vid-atual-thumb" id="vid-atual-thumb" alt="" hidden>
        <span class="vid-barra-rotulo" id="vid-nome">Nenhum filme aberto</span>
      </div>
      <div class="vid-barra-grupo" role="group" aria-label="Acções principais">
        <button type="button" class="vid-chip on" data-vid-pos="lado">◫ Lado a lado</button>
        <button type="button" class="vid-chip" data-vid-pos="tr">↗ Overlay</button>
        <button type="button" class="vid-chip on" id="vid-cc-toggle" aria-pressed="true">Legendas CC</button>
        <button type="button" class="vid-chip" id="vid-mic" aria-pressed="false">🎙 Ouvir áudio</button>
        <button type="button" class="vid-chip" id="vid-fullscreen">⛶ Ecrã inteiro</button>
        <button type="button" class="vid-chip" id="vid-limpar" hidden>Fechar</button>
      </div>
      <details class="vid-avancado">
        <summary>⚙ Opções avançadas (posição, tamanho, sincronia, OCR e gravação)</summary>
        <div class="vid-avancado-grid">
          <div class="vid-barra-grupo" role="group" aria-label="Posição da janela">
            <span class="vid-lbl">Posição:</span>
            <button type="button" class="vid-chip" data-vid-pos="br">↘ Inf Dir</button>
            <button type="button" class="vid-chip" data-vid-pos="bl">↙ Inf Esq</button>
            <button type="button" class="vid-chip" data-vid-pos="tl">↖ Sup Esq</button>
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
            <button type="button" class="vid-chip" id="vid-sync-menos">−0,5s</button>
            <span class="vid-sync-val" id="vid-sync-val">+0,0s</span>
            <button type="button" class="vid-chip" id="vid-sync-mais">+0,5s</button>
          </div>
          <div class="vid-barra-grupo">
            <button type="button" class="vid-chip" id="vid-scan-btn" aria-pressed="false">Scan de texto (OCR)</button>
            <button type="button" class="vid-chip" id="vid-transcrever-btn" disabled>Transcrever áudio (API)</button>
            <button type="button" class="vid-chip" id="vid-extrair-audio" disabled>Extrair áudio (.wav)</button>
            <button type="button" class="vid-chip" id="vid-gravar-boneco" disabled>Gravar com boneco (.webm)</button>
          </div>
        </div>
      </details>
    </section>

    <div class="vid-tabs" role="tablist" aria-label="Escolher fonte de vídeo">
      <button type="button" class="vid-tab on" role="tab" aria-selected="true" data-vid-tab="bib">Biblioteca &amp; YouTube</button>
      <button type="button" class="vid-tab" role="tab" aria-selected="false" data-vid-tab="ficheiro">Vídeo Local &amp; Áudio WhatsApp</button>
      <button type="button" class="vid-tab" role="tab" aria-selected="false" data-vid-tab="ecra">Ecrã ao Vivo &amp; Demos 0 MB</button>
    </div>

    <section class="vid-tab-painel" id="vid-tab-bib">
      <div class="vid-yt-bar" role="search" aria-label="Carregar link de vídeo ou YouTube" style="margin-top:0">
        <input type="url" id="vid-yt-url" placeholder="Cola qualquer link do YouTube ou URL directo (.mp4, .webm, .mp3)…" aria-label="Link do vídeo ou áudio">
        <button class="bt primario" id="vid-yt-btn" type="button">Extrair &amp; Carregar</button>
      </div>
      <div class="vid-bib-grid">${bibHtml}</div>
    </section>

    <section class="vid-tab-painel" id="vid-tab-ficheiro" hidden>
      <div class="vid-acoes-topo" style="margin-top:0">
        <label class="bt primario vid-btn-file">
          Escolher vídeo / áudio WhatsApp / legendas
          <input type="file" id="vid-files" multiple accept="video/*,audio/*,.mp4,.m4v,.mov,.webm,.ogv,.ogg,.opus,.mp3,.wav,.m4a,.mkv,.avi,.srt,.vtt,.ass,.ssa,text/plain">
        </label>
        <label class="bt vid-btn-file">
          Pasta do filme
          <input type="file" id="vid-pasta" webkitdirectory directory multiple>
        </label>
        <label class="bt vid-btn-file">
          Adicionar legendas (.srt/.vtt)
          <input type="file" id="vid-sub-so" accept=".srt,.vtt,.ass,.ssa,text/plain">
        </label>
      </div>
      <p class="dica" style="margin:10px 0 0">Ao abrir um vídeo local, capturamos automaticamente um fotograma de miniatura, lemos legendas embutidas (tx3g) e libertamos «Extrair áudio (.wav)» e «Gravar com boneco (.webm)».</p>
    </section>

    <section class="vid-tab-painel" id="vid-tab-ecra" hidden>
      <div class="vid-acoes-topo" style="margin-top:0">
        <button class="bt primario" id="vid-ecra-btn" type="button">Capturar vídeo ao vivo na tela</button>
        <button class="bt" id="vid-demo-btn" type="button">Vídeo Básico LGA (0 MB)</button>
        <button class="bt" id="vid-billy-btn" type="button">Billy Graham (0 MB)</button>
      </div>
      <p class="dica" style="margin:10px 0 0">Captura qualquer vídeo ou chamada ao vivo no ecrã e activa «Scan de texto» ou «Microfone» na barra acima.</p>
    </section>

    <section class="vid-painel-falas" aria-label="Falas do vídeo">
      <div class="vid-falas-topo">
        <div class="vid-falas-nav">
          <button class="bt" id="vid-prev" type="button" disabled>‹ Fala anterior</button>
          <button class="bt" id="vid-next" type="button" disabled>Fala seguinte ›</button>
          <span class="vid-contas" id="vid-contas">0 falas</span>
        </div>
        <div class="vid-falas-exp">
          <input class="vid-busca" id="vid-busca" type="search" placeholder="Procurar fala…" aria-label="Procurar fala no vídeo">
          <button class="bt" id="vid-colar-btn" type="button">Colar texto / transcrição</button>
          <button class="bt" id="vid-exportar" type="button" disabled>Exportar glosas (.txt)</button>
          <button class="bt" id="vid-exportar-srt" type="button" disabled>Exportar .srt</button>
        </div>
      </div>
      <div class="vid-colar-box" id="vid-colar-box" hidden>
        <textarea id="vid-colar-txt" rows="4" placeholder="Cola aqui qualquer texto ou legenda de um vídeo para o kuzayIA Signer sinalizar em blocos sincronizados…"></textarea>
        <div class="vid-colar-acoes">
          <button class="bt primario" id="vid-colar-aplicar" type="button">Aplicar ao vídeo</button>
          <button class="bt" id="vid-colar-fechar" type="button">Cancelar</button>
        </div>
      </div>
      <ul class="vid-lista" id="vid-cues" aria-label="Lista de falas">
        <li class="vid-vazio">Ainda sem falas. Escolhe um filme/áudio, cola um link do YouTube ou experimenta o filme de exemplo.</li>
      </ul>
    </section>

    <section class="vid-ext-card" aria-label="Overlay noutros navegadores e telemóvel">
      <div class="vid-ext-info">
        <h2>Queres traduzir vídeos no YouTube, Netflix, WhatsApp Web ou noutros browsers?</h2>
        <p>Instala a extensão <strong>kuzayIA Signer</strong> (Chrome, Edge, Brave, Opera e Firefox) para abrir o overlay flutuante sobre qualquer página ou vídeo, clicar em textos como no VLibras ou ouvir áudios.</p>
      </div>
      <a class="bt primario" href="extensao/agatha-signer.zip" download>Descarregar extensão (.zip)</a>
    </section>

    <details class="nota">
      <summary>O que esta página não faz</summary>
      <p><strong>Transcrever automaticamente um ficheiro de vídeo sem legendas:</strong> sem servidor pago por minuto de áudio, o ficheiro não é transcrito sozinho; usa as legendas do filme, o link do YouTube, o «Scan de texto no vídeo» ou liga «Ouvir áudio pelo microfone».</p>
      <p><strong>Traduzir para LGA:</strong> a glosa e as poses são material de estudo por validar — não substituem um intérprete surdo de Língua Gestual Angolana.</p>
    </details>`;
  }

  function ligar() {
    ST.ativo = true;
    carregarPrefs();
    aplicarEstiloOverlay();
    ligarArrastoOverlay();

    $('#vid-yt-btn')?.addEventListener('click', () => carregarLink());
    $('#vid-yt-url')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); carregarLink(); } });
    $('#vid-ecra-btn')?.addEventListener('click', capturarEcraAoVivo);
    $('#vid-scan-btn')?.addEventListener('click', alternarScan);
    $('#vid-transcrever-btn')?.addEventListener('click', async () => {
      const fich = ST.audioFich || ST.video;
      if (!fich) return;
      const bt = $('#vid-transcrever-btn');
      if (bt) { bt.disabled = true; bt.textContent = 'A processar…'; }
      const bytesToBase64 = (u8) => {
        let bin = '';
        for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode(...u8.subarray(i, i + 8192));
        return btoa(bin);
      };
      const wavMono16k = (samples, sr) => {
        const bytes = 44 + samples.length * 2;
        const ab = new ArrayBuffer(bytes);
        const v = new DataView(ab);
        const txt = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
        txt(0, 'RIFF'); v.setUint32(4, bytes - 8, true); txt(8, 'WAVE'); txt(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
        v.setUint16(32, 2, true); v.setUint16(34, 16, true);
        txt(36, 'data'); v.setUint32(40, samples.length * 2, true);
        let o = 44;
        for (let i = 0; i < samples.length; i++, o += 2) {
          const s = Math.max(-1, Math.min(1, samples[i]));
          v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        }
        return new Uint8Array(ab);
      };

      try {
        if (fich.size <= 3000000) {
          setStatus('A enviar áudio para transcrição automática…');
          const b64 = bytesToBase64(new Uint8Array(await fich.arrayBuffer()));
          const r = await fetch('api/transcrever', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ audioBase64: b64, mime: fich.type || 'audio/ogg', nome: fich.name }),
          });
          const d = await r.json();
          if (r.status === 503 && d && d.motivo === 'sem_chave') {
            setStatus('Falta configurar GROQ_API_KEY, OPENAI_API_KEY, DEEPGRAM_API_KEY ou GEMINI_API_KEY no servidor. Podes usar «Microfone» ou «Colar texto» já sem chave.', true);
            return;
          }
          if (!r.ok || !d || !d.ok || !Array.isArray(d.cues) || !d.cues.length) {
            setStatus((d && d.motivo) || 'Não foi possível transcrever este áudio.', true);
            return;
          }
          ST.cues = d.cues.slice(0, MAX_FALAS);
          ST.atual = -1; ST.cueSig = '';
          pintarListaFalas();
          irParaFala(0);
          setStatus('Transcrição concluída (' + (d.motor || 'API') + '): ' + ST.cues.length + ' falas sincronizadas!');
          return;
        }

        /* Filmes e vídeos longos (> 3 MB): reamostra para 16 kHz mono WAV e processa em
           blocos de 50s antes do Play para não lagar e ficar 100% sincronizado. */
        const AC = global.AudioContext || global.webkitAudioContext;
        const OAC = global.OfflineAudioContext || global.webkitOfflineAudioContext;
        if (!AC || !OAC) {
          setStatus('Este browser não suporta pré-processamento de áudio longo. Usa um .srt ou «Microfone».', true);
          return;
        }
        setStatus('A extrair banda sonora (16 kHz mono) para pré-transcrição sem lag…');
        const ctx = new AC();
        let decoded;
        try { decoded = await ctx.decodeAudioData(await fich.arrayBuffer()); }
        finally { try { ctx.close(); } catch (e) {} }

        const sr = 16000;
        const off = new OAC(1, Math.ceil(decoded.duration * sr), sr);
        const src = off.createBufferSource();
        src.buffer = decoded;
        src.connect(off.destination);
        src.start(0);
        const monoBuf = await off.startRendering();
        const pcm = monoBuf.getChannelData(0);

        const blocoSeg = 50;
        const blocoSamples = blocoSeg * sr;
        const totalBlocos = Math.ceil(pcm.length / blocoSamples);
        const todasFalas = [];

        for (let bIdx = 0; bIdx < totalBlocos; bIdx++) {
          if (!ST.ativo) return;
          const iniSample = bIdx * blocoSamples;
          const fimSample = Math.min(pcm.length, iniSample + blocoSamples);
          const iniSeg = iniSample / sr;
          setStatus('A pré-transcrever filme: bloco ' + (bIdx + 1) + ' de ' + totalBlocos + ' (' + fmtTempo(iniSeg) + ')…');
          const wavU8 = wavMono16k(pcm.subarray(iniSample, fimSample), sr);
          const r = await fetch('api/transcrever', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ audioBase64: bytesToBase64(wavU8), mime: 'audio/wav', nome: 'bloco-' + bIdx + '.wav' }),
          });
          const d = await r.json();
          if (r.status === 503 && d && d.motivo === 'sem_chave') {
            setStatus('Falta configurar GROQ_API_KEY, OPENAI_API_KEY, DEEPGRAM_API_KEY ou GEMINI_API_KEY no servidor para pré-transcrever filmes longos.', true);
            return;
          }
          if (r.ok && d && d.ok && Array.isArray(d.cues)) {
            d.cues.forEach((c) => {
              if (todasFalas.length < MAX_FALAS) {
                todasFalas.push({ ini: c.ini + iniSeg, fim: c.fim + iniSeg, texto: c.texto });
              }
            });
          }
        }

        if (!todasFalas.length) {
          setStatus('Nenhuma fala detectada no áudio do filme.', true);
          return;
        }
        ST.cues = todasFalas;
        ST.atual = -1; ST.cueSig = '';
        pintarListaFalas();
        irParaFala(0);
        setStatus('Filme pré-transcrito (' + ST.cues.length + ' falas sincronizadas)! Carrega em ▶ para ver sem lag.');
      } catch (e) {
        setStatus('Erro ao pré-transcrever o vídeo: ' + (e.message || 'verifica a ligação'), true);
      } finally {
        if (bt) { bt.disabled = !ST.video && !ST.audioFich; bt.textContent = 'Transcrever áudio (API)'; }
      }
    });
    $('#vid-extrair-audio')?.addEventListener('click', extrairAudioWav);
    $('#vid-gravar-boneco')?.addEventListener('click', iniciarGravacaoVideo);

    const alternarReproducao = () => {
      if (ST.demo) {
        if (ST.demoT >= DEMO_DURACAO - 0.1) ST.demoT = 0;
        ST.demoPlay = !ST.demoPlay;
      } else if (ST.ytId) {
        mostrarPoster(false);
        ytCmd(ST.ytTocando ? 'pauseVideo' : 'playVideo');
        ST.ytTocando = !ST.ytTocando;
      } else if (ST.audioFich) {
        const a = $('#vid-audio-player');
        if (a && a.src) { if (a.paused) a.play().catch(() => {}); else a.pause(); }
      } else {
        const v = $('#vid-player');
        if (v && (v.src || v.srcObject)) { if (v.paused) v.play().catch(() => {}); else v.pause(); }
      }
      atualizarBarraCinema();
    };
    const saltarSegundos = (delta) => {
      if (ST.demo) {
        ST.demoT = Math.max(0, Math.min(DEMO_DURACAO, ST.demoT + delta));
        desenharCanvasDemo(ST.demoT);
      } else if (ST.ytId) {
        const novo = Math.max(0, ST.ytTempo + delta);
        ST.ytTempo = novo;
        ytCmd('seekTo', [novo, true]);
      } else if (ST.audioFich) {
        const a = $('#vid-audio-player');
        if (a && a.src) a.currentTime = Math.max(0, (a.currentTime || 0) + delta);
      } else {
        const v = $('#vid-player');
        if (v && v.src) v.currentTime = Math.max(0, (v.currentTime || 0) + delta);
      }
      atualizarBarraCinema();
    };

    $('#vid-poster-play')?.addEventListener('click', alternarReproducao);
    $('#vid-ctrl-play')?.addEventListener('click', alternarReproducao);
    $('#vid-ctrl-recuar')?.addEventListener('click', () => saltarSegundos(-10));
    $('#vid-ctrl-avancar')?.addEventListener('click', () => saltarSegundos(10));
    $('#vid-ctrl-prog')?.addEventListener('input', (e) => {
      const ratio = Number(e.target.value) / 1000;
      if (ST.demo) {
        ST.demoT = ratio * DEMO_DURACAO;
        desenharCanvasDemo(ST.demoT);
      } else if (ST.ytId) {
        const dur = ST.ytDur || (ST.cues.length ? ST.cues[ST.cues.length - 1].fim : 60);
        ST.ytTempo = ratio * dur;
        ytCmd('seekTo', [ST.ytTempo, true]);
      } else if (ST.audioFich) {
        const a = $('#vid-audio-player');
        if (a && a.duration) a.currentTime = ratio * a.duration;
      } else {
        const v = $('#vid-player');
        if (v && v.duration) v.currentTime = ratio * v.duration;
      }
      atualizarBarraCinema();
    });
    $('#vid-ctrl-mute')?.addEventListener('click', () => {
      if (ST.ytId) {
        ytCmd(ST.ytMuted ? 'unMute' : 'mute');
        ST.ytMuted = !ST.ytMuted;
      } else if (ST.audioFich) {
        const a = $('#vid-audio-player');
        if (a) a.muted = !a.muted;
      } else {
        const v = $('#vid-player');
        if (v) v.muted = !v.muted;
      }
      atualizarBarraCinema();
    });
    $('#vid-ctrl-vel')?.addEventListener('click', () => {
      const opcoes = [0.75, 1, 1.25, 1.5];
      const atual = ST.demo ? ST.demoVel : (ST.ytId ? ST.ytVel : (($('#vid-player')?.playbackRate) || 1));
      const prox = opcoes[(opcoes.indexOf(atual) + 1) % opcoes.length] || 1;
      if (ST.demo) ST.demoVel = prox;
      else if (ST.ytId) { ST.ytVel = prox; ytCmd('setPlaybackRate', [prox]); }
      else if (ST.audioFich) { const a = $('#vid-audio-player'); if (a) a.playbackRate = prox; }
      else { const v = $('#vid-player'); if (v) v.playbackRate = prox; }
      atualizarBarraCinema();
    });
    $('#vid-ctrl-fs')?.addEventListener('click', async () => {
      const box = $('#vid-cinema-palco');
      if (!box) return;
      try { if (document.fullscreenElement) await document.exitFullscreen(); else await box.requestFullscreen(); }
      catch (e) { box.classList.toggle('cheio'); }
    });

    $('#vid-ov-repetir')?.addEventListener('click', () => {
      if (ST.atual >= 0) irParaFala(ST.atual);
    });
    $('#vid-ov-vel')?.addEventListener('click', (e) => {
      const opcoes = [1, 1.35, 1.65, 2, 0.75];
      ST.sinalVel = opcoes[(opcoes.indexOf(ST.sinalVel) + 1) % opcoes.length] || 1.35;
      e.target.textContent = String(ST.sinalVel).replace('.', ',') + '×';
    });
    $('#vid-ov-pausa')?.addEventListener('click', (e) => {
      ST.sinalPausado = !ST.sinalPausado;
      e.target.textContent = ST.sinalPausado ? '▶' : '⏸';
    });

    $('#vid-colar-btn')?.addEventListener('click', () => {
      const box = $('#vid-colar-box');
      if (box) box.hidden = !box.hidden;
    });
    $('#vid-colar-fechar')?.addEventListener('click', () => {
      const box = $('#vid-colar-box');
      if (box) box.hidden = true;
    });
    $('#vid-colar-aplicar')?.addEventListener('click', () => {
      const txt = ($('#vid-colar-txt')?.value || '').trim();
      if (!txt) return;
      const srt = parseLegendas(txt);
      ST.cues = srt.length ? srt.slice(0, MAX_FALAS) : cuesDeResumo(txt);
      ST.atual = -1; ST.cueSig = '';
      const box = $('#vid-colar-box');
      if (box) box.hidden = true;
      pintarListaFalas();
      if (ST.cues.length) {
        irParaFala(0);
        setStatus('Transcrição aplicada (' + ST.cues.length + ' falas sincronizadas com a sinalizadora).');
      }
    });

    $('#vid-files')?.addEventListener('change', (e) => { abrirFicheiros(e.target.files); e.target.value = ''; });
    $('#vid-pasta')?.addEventListener('change', (e) => { abrirFicheiros(e.target.files); e.target.value = ''; });
    $('#vid-sub-so')?.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0]; e.target.value = '';
      if (f) carregarLegendaSozinha(f);
    });

    const dz = $('#vid-dropzone'), palco = $('#vid-cinema-palco');
    [dz, palco].forEach((alvo) => {
      if (!alvo) return;
      alvo.addEventListener('dragover', (e) => { e.preventDefault(); alvo.classList.add('arrastar'); });
      alvo.addEventListener('dragleave', () => alvo.classList.remove('arrastar'));
      alvo.addEventListener('drop', (e) => {
        e.preventDefault(); alvo.classList.remove('arrastar');
        if (e.dataTransfer && e.dataTransfer.files) abrirFicheiros(e.dataTransfer.files);
      });
    });

    $('#vid-demo-btn')?.addEventListener('click', () => iniciarDemo('basico'));
    $('#vid-demo-btn-2')?.addEventListener('click', () => iniciarDemo('basico'));
    $('#vid-billy-btn')?.addEventListener('click', () => iniciarDemo('billy'));
    $('#vid-billy-btn-2')?.addEventListener('click', () => iniciarDemo('billy'));
    $('#vid-limpar')?.addEventListener('click', limparTudo);

    const qStr = (global.location.hash || '').split('?')[1] || '';
    const q = new URLSearchParams(qStr);
    if (q.get('demo') === 'billy') iniciarDemo('billy');
    else if (q.get('demo') === 'basico') iniciarDemo('basico');
    else if (q.get('yt')) carregarYoutube(q.get('yt'), q.get('titulo') || '', q.get('resumo') || '');
    else carregarYoutube('6ATJ6avomUg', 'Billy Graham — Quem é Jesus Cristo? (Legendado PT)', 'Quem é Jesus Cristo. Hoje falamos sobre fé, esperança, amor e paz no coração. Deus ajuda a família e traz luz para o caminho.');

    $$('[data-vid-tab]').forEach((tb) => {
      tb.addEventListener('click', () => {
        const k = tb.dataset.vidTab;
        $$('[data-vid-tab]').forEach(x => {
          const on = x === tb;
          x.classList.toggle('on', on);
          x.setAttribute('aria-selected', String(on));
        });
        ['bib', 'ficheiro', 'ecra'].forEach((id) => {
          const p = $('#vid-tab-' + id);
          if (p) p.hidden = id !== k;
        });
      });
    });

    $$('[data-vid-preset]').forEach((bt) => {
      bt.addEventListener('click', () => {
        const p = bt.dataset.vidPreset || '';
        if (p === 'demo:billy') iniciarDemo('billy');
        else if (p === 'demo:basico') iniciarDemo('basico');
        else if (p.startsWith('yt:')) {
          carregarYoutube(p.slice(3), bt.dataset.vidTitulo || '', bt.dataset.vidResumo || '');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    const demoPlay = $('#vid-demo-play'), demoProg = $('#vid-demo-prog');
    demoPlay?.addEventListener('click', () => {
      if (!ST.demo) return;
      if (ST.demoT >= DEMO_DURACAO - 0.1) ST.demoT = 0;
      ST.demoPlay = !ST.demoPlay;
      demoPlay.textContent = ST.demoPlay ? '⏸ Pausar' : '▶ Reproduzir';
    });
    demoProg?.addEventListener('input', () => {
      if (!ST.demo) return;
      ST.demoT = (Number(demoProg.value) / 1000) * DEMO_DURACAO;
      desenharCanvasDemo(ST.demoT);
    });

    $('#vid-player')?.addEventListener('seeked', () => { ST.atual = -1; ST.cueSig = ''; });
    $('#vid-player')?.addEventListener('ended', () => { if (ST.gravando) pararGravacaoVideo(); });

    $$('[data-vid-pos]').forEach(b => b.addEventListener('click', () => {
      ST.pos = b.dataset.vidPos; ST.dragX = null; ST.dragY = null;
      aplicarEstiloOverlay(); guardarPrefs();
      if (global.AVATAR && global.AVATAR.pronto) setTimeout(() => global.AVATAR.enquadrar('peito', 1.08), 80);
    }));
    $$('[data-vid-tam]').forEach(b => b.addEventListener('click', () => {
      ST.tam = b.dataset.vidTam; aplicarEstiloOverlay(); guardarPrefs();
    }));
    $('#vid-opac')?.addEventListener('input', (e) => {
      ST.opac = Number(e.target.value); aplicarEstiloOverlay(); guardarPrefs();
    });
    $('#vid-sync-menos')?.addEventListener('click', () => { ST.offset = Math.round((ST.offset - 0.5) * 10) / 10; ST.atual = -1; aplicarEstiloOverlay(); });
    $('#vid-sync-mais')?.addEventListener('click', () => { ST.offset = Math.round((ST.offset + 0.5) * 10) / 10; ST.atual = -1; aplicarEstiloOverlay(); });
    $('#vid-cc-toggle')?.addEventListener('click', () => { ST.mostrarCC = !ST.mostrarCC; aplicarEstiloOverlay(); guardarPrefs(); });
    $('#vid-fullscreen')?.addEventListener('click', async () => {
      const box = $('#vid-cinema-palco');
      if (!box) return;
      try { if (document.fullscreenElement) await document.exitFullscreen(); else await box.requestFullscreen(); }
      catch (e) { box.classList.toggle('cheio'); }
    });
    $('#vid-ov-ocultar')?.addEventListener('click', () => { ST.oculto = true; aplicarEstiloOverlay(); });
    $('#vid-reabrir-ov')?.addEventListener('click', () => { ST.oculto = false; aplicarEstiloOverlay(); });
    $('#vid-mic')?.addEventListener('click', alternarMic);
    $('#vid-prev')?.addEventListener('click', () => irParaFala(ST.atual <= 0 ? 0 : ST.atual - 1));
    $('#vid-next')?.addEventListener('click', () => irParaFala(ST.atual + 1));
    $('#vid-cues')?.addEventListener('click', (e) => { const b = e.target.closest('[data-fala]'); if (b) irParaFala(Number(b.dataset.fala)); });
    $('#vid-busca')?.addEventListener('input', (e) => { ST.filtro = e.target.value; pintarListaFalas(); });

    $('#vid-exportar')?.addEventListener('click', () => {
      if (!ST.cues.length) return;
      const b = bridge();
      const linhas = ['VIVA SURDO — GLOSA DE VÍDEO FALA A FALA', 'Vídeo: ' + (ST.videoNome || '—'), ''];
      ST.cues.forEach((c, i) => {
        const res = b.analisarEmBeats ? b.analisarEmBeats(c.texto) : { frases: [] };
        const glosa = res.frases && res.frases[0] && global.glosaTexto ? global.glosaTexto(res.frases[0]) : '—';
        linhas.push(String(i + 1).padStart(3, '0') + ' [' + fmtTempo(c.ini) + ' → ' + fmtTempo(c.fim) + '] ' + c.texto);
        linhas.push('    GLOSA: ' + glosa);
      });
      baixar('vivasurdo-glosa-' + (baseNome(ST.videoNome) || 'video') + '.txt', linhas.join('\n') + '\n', 'text/plain;charset=utf-8');
    });

    $('#vid-exportar-srt')?.addEventListener('click', () => {
      if (!ST.cues.length) return;
      const srt = ST.cues.map((c, i) => (i + 1) + '\n' + fmtSrt(c.ini) + ' --> ' + fmtSrt(c.fim) + '\n' + c.texto + '\n').join('\n');
      baixar('vivasurdo-' + (baseNome(ST.videoNome) || 'legendas') + '.srt', srt, 'text/plain;charset=utf-8');
    });

    global.addEventListener('message', onYoutubeMessage);
    document.addEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (!ST.ativo || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return;
    if ((e.key === 'o' || e.key === 'O') && $('#vid-cinema-palco') && !$('#vid-cinema-palco').hidden) {
      e.preventDefault();
      ST.oculto = !ST.oculto;
      aplicarEstiloOverlay();
    }
  }

  function desmontar() {
    if (!ST.ativo) return;
    ST.ativo = false;
    global.removeEventListener('message', onYoutubeMessage);
    document.removeEventListener('keydown', onKey);
    if (ST.raf) { cancelAnimationFrame(ST.raf); ST.raf = 0; }
    limparMidiaInterna();
    const b = bridge();
    if (b.devolverAvatar) b.devolverAvatar();
  }

  global.VIDEO_MODO = {
    vista,
    ligar,
    desmontar,
    pararVideo: () => {
      ST.demoPlay = false;
      const p = $('#vid-player'); if (p) try { p.pause(); } catch (e) { /* ok */ }
      const a = $('#vid-audio-player'); if (a) try { a.pause(); } catch (e) { /* ok */ }
    },
  };
})(window);
