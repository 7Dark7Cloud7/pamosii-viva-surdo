/* GET /api/youtube?v=<id_ou_url>
   Extrai legendas/transcrição pública de um vídeo do YouTube (Innertube ANDROID +
   timedtext format="3" / vtt / json3 / xml), traduz para PT quando necessário e
   agrupa em frases fluidas para sincronizar a sinalizadora 3D.                */
'use strict';

const MAX_FALAS = 1200;
const TEMPO_LIMITE = 15000;
const YT_UA_ANDROID = 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip';
const YT_UA_WEB = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const CACHE_YT = new Map();

function extrairId(entrada) {
  const s = String(entrada || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith('http') ? s : 'https://' + s);
    if (u.hostname.includes('youtu.be')) {
      const p = u.pathname.split('/').filter(Boolean)[0];
      if (p && /^[A-Za-z0-9_-]{11}$/.test(p)) return p;
    }
    const v = u.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const m = u.pathname.match(/\/(?:shorts|live|embed|v)\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
  } catch (e) { /* não é URL válido */ }
  const m2 = s.match(/([A-Za-z0-9_-]{11})/);
  return m2 ? m2[1] : '';
}

function decodificarEntidades(txt) {
  return String(txt || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseJson3(json) {
  if (!json || !Array.isArray(json.events)) return [];
  const out = [];
  for (const ev of json.events) {
    if (!Array.isArray(ev.segs)) continue;
    const texto = decodificarEntidades(ev.segs.map(s => s.utf8 || '').join(' '));
    if (!texto) continue;
    const ini = (Number(ev.tStartMs) || 0) / 1000;
    const dur = Math.max(0.4, (Number(ev.dDurationMs) || 2400) / 1000);
    out.push({ ini, fim: ini + dur, texto });
  }
  return out;
}

function parseTimedText3(xml) {
  const out = [];
  const re = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = m[1];
    const tM = attrs.match(/\bt="(\d+)"/);
    if (!tM) continue;
    const dM = attrs.match(/\bd="(\d+)"/);
    const ini = Number(tM[1]) / 1000;
    const dur = Math.max(0.4, (dM ? Number(dM[1]) : 2400) / 1000);
    const inner = m[2];
    const segs = [...inner.matchAll(/<s\b[^>]*>([\s\S]*?)<\/s>/g)].map(x => x[1]);
    const raw = segs.length ? segs.join(' ') : inner;
    const texto = decodificarEntidades(raw);
    if (!texto) continue;
    out.push({ ini, fim: ini + dur, texto });
  }
  return out;
}

function parseXml(xml) {
  const out = [];
  const re = /<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = m[1];
    const s = attrs.match(/\bstart="([^"]+)"/);
    const d = attrs.match(/\bdur="([^"]+)"/);
    const ini = s ? Number(s[1]) : 0;
    const dur = Math.max(0.4, d ? Number(d[1]) : 2.5);
    const texto = decodificarEntidades(m[2]);
    if (!texto) continue;
    out.push({ ini, fim: ini + dur, texto });
  }
  return out;
}

function limparTextoFala(s) {
  return String(s || '')
    .replace(/\[(?:m[úu]sica|music|aplausos|applause|risos|laughter|som|sound)[^\]]*\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function agruparCues(brutos) {
  const limpos = [];
  for (const c of brutos) {
    const texto = limparTextoFala(c.texto);
    if (!texto) continue;
    const prev = limpos[limpos.length - 1];
    if (prev && prev.texto.toLowerCase() === texto.toLowerCase() && Math.abs(c.ini - prev.ini) < 2.0) {
      prev.fim = Math.max(prev.fim, c.fim);
      continue;
    }
    limpos.push({ ini: c.ini, fim: Math.max(c.ini + 0.5, c.fim), texto });
  }

  const out = [];
  let acc = null;
  for (const c of limpos) {
    if (!acc) {
      acc = { ini: c.ini, fim: c.fim, texto: c.texto };
      continue;
    }
    const pausa = c.ini - acc.fim;
    const proxLen = acc.texto.length + 1 + c.texto.length;
    const durAcc = Math.max(c.fim, acc.fim) - acc.ini;
    const fechaPont = /[.!?…]$/.test(acc.texto);
    if (!fechaPont && pausa <= 1.0 && proxLen <= 95 && durAcc <= 5.5) {
      acc.texto = acc.texto + ' ' + c.texto;
      acc.fim = Math.max(acc.fim, c.fim);
    } else {
      if (acc.fim - acc.ini < 1.2) acc.fim = Math.min(c.ini, acc.ini + 1.8);
      out.push(acc);
      if (out.length >= MAX_FALAS) { acc = null; break; }
      acc = { ini: c.ini, fim: c.fim, texto: c.texto };
    }
  }
  if (acc && out.length < MAX_FALAS) out.push(acc);
  return out.map(c => ({
    ini: Math.round(c.ini * 100) / 100,
    fim: Math.round(Math.max(c.ini + 0.8, c.fim) * 100) / 100,
    texto: c.texto,
  }));
}

function escolherFaixa(tracks) {
  if (!Array.isArray(tracks) || !tracks.length) return null;
  const prioridades = ['pt-PT', 'pt-BR', 'pt', 'a.pt'];
  for (const lang of prioridades) {
    const t = tracks.find(x => (x.languageCode || '').toLowerCase() === lang.toLowerCase() || x.vssId === lang);
    if (t) return { track: t, traduzida: false };
  }
  const qualquerPt = tracks.find(x => /^pt/i.test(x.languageCode || ''));
  if (qualquerPt) return { track: qualquerPt, traduzida: false };
  const manual = tracks.find(x => x.kind !== 'asr');
  return { track: manual || tracks[0], traduzida: true };
}

function parseCorpoLegenda(corpo) {
  const txt = String(corpo || '').trim();
  if (!txt) return [];
  let brutos = [];
  if (txt.startsWith('{')) {
    try { brutos = parseJson3(JSON.parse(txt)); } catch (e) { brutos = []; }
  }
  if (!brutos.length && /<p\b[^>]*\bt="/.test(txt)) brutos = parseTimedText3(txt);
  if (!brutos.length) brutos = parseXml(txt);
  return agruparCues(brutos);
}

async function baixarFaixa(baseUrl, traduzirPt, signal) {
  const candidatas = [];
  if (traduzirPt) candidatas.push(baseUrl + (baseUrl.includes('?') ? '&' : '?') + 'tlang=pt');
  candidatas.push(baseUrl);
  candidatas.push(baseUrl + (baseUrl.includes('?') ? '&' : '?') + 'fmt=srv1');

  let ultimoStatus = 0;
  for (const url of candidatas) {
    try {
      const r = await fetch(url, {
        headers: { 'user-agent': YT_UA_ANDROID, 'accept-language': 'pt-PT,pt;q=0.9,en;q=0.7' },
        signal,
      });
      ultimoStatus = r.status;
      if (!r.ok) continue;
      const corpo = await r.text();
      const cues = parseCorpoLegenda(corpo);
      if (cues.length) return { cues, traduzidaOk: url.includes('tlang=pt') };
    } catch (e) { /* tenta próxima candidata */ }
  }
  return { cues: [], traduzidaOk: false, status: ultimoStatus };
}

async function obterLegendasYoutube(entrada) {
  const id = extrairId(entrada);
  if (!id) return { ok: false, motivo: 'Link ou ID do YouTube inválido.' };

  const cached = CACHE_YT.get(id);
  if (cached && Date.now() - cached.ts < 300000) return cached.data;

  const ctrl = new AbortController();
  const relogio = setTimeout(() => ctrl.abort(), TEMPO_LIMITE);
  try {
    const resp = await fetch('https://www.youtube.com/watch?v=' + id + '&hl=pt', {
      headers: {
        'user-agent': YT_UA_WEB,
        'accept-language': 'pt-PT,pt;q=0.9,en;q=0.7',
        'cookie': 'CONSENT=YES+cb.20210328-17-p0.pt+FX+999',
      },
      signal: ctrl.signal,
    });
    if (!resp.ok) return { ok: false, id, motivo: 'O YouTube recusou o pedido (' + resp.status + ').' };
    const html = await resp.text();
    const tituloM = html.match(/<title>([^<]+)<\/title>/i);
    let title = tituloM ? decodificarEntidades(tituloM[1].replace(/\s*-\s*YouTube\s*$/i, '')) : 'Vídeo do YouTube';
    let duration = 0;
    const durHtmlM = html.match(/"lengthSeconds":"(\d+)"/);
    if (durHtmlM) duration = Number(durHtmlM[1]) || 0;

    let tracks = [];
    const keyM = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
    if (keyM) {
      try {
        const itResp = await fetch('https://www.youtube.com/youtubei/v1/player?key=' + keyM[1], {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 30, hl: 'pt' } },
            videoId: id,
          }),
          signal: ctrl.signal,
        });
        if (itResp.ok) {
          const itJson = await itResp.json();
          const itCaps = itJson?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
          if (Array.isArray(itCaps) && itCaps.length) tracks = itCaps;
          if (itJson?.videoDetails?.title) title = String(itJson.videoDetails.title);
          if (itJson?.videoDetails?.lengthSeconds) duration = Number(itJson.videoDetails.lengthSeconds) || duration;
        }
      } catch (e) { /* tenta fallback pelo HTML */ }
    }

    if (!tracks.length) {
      const capM = html.match(/"captionTracks"\s*:\s*(\[[\s\S]*?\])\s*,\s*"/);
      if (capM) {
        try { tracks = JSON.parse(capM[1]); } catch (e) { tracks = []; }
      }
    }

    if (!tracks.length) {
      return { ok: false, id, title, duration, motivo: 'Este vídeo não tem legendas ou transcrição pública no YouTube.' };
    }

    const escolha = escolherFaixa(tracks);
    if (!escolha || !escolha.track || !escolha.track.baseUrl) {
      return { ok: false, id, title, duration, motivo: 'Nenhuma faixa de legendas legível foi encontrada.' };
    }

    const resFaixa = await baixarFaixa(escolha.track.baseUrl, escolha.traduzida && escolha.track.isTranslatable, ctrl.signal);
    if (!resFaixa.cues.length) {
      return {
        ok: false,
        id,
        title,
        duration,
        motivo: resFaixa.status ? ('Falha ao descarregar as legendas (' + resFaixa.status + ').') : 'As legendas deste vídeo vieram vazias.',
      };
    }

    const out = {
      ok: true,
      id,
      title,
      duration: duration || Math.ceil(resFaixa.cues[resFaixa.cues.length - 1].fim),
      lang: resFaixa.traduzidaOk ? 'pt (traduzida)' : (escolha.track.languageCode || 'pt'),
      cues: resFaixa.cues,
    };
    CACHE_YT.set(id, { ts: Date.now(), data: out });
    return out;
  } catch (e) {
    return { ok: false, id, motivo: 'Não foi possível contactar o YouTube neste momento.' };
  } finally {
    clearTimeout(relogio);
  }
}

async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, motivo: 'Método não permitido.' }));
    return;
  }
  let v = '';
  try {
    const u = new URL(req.url, 'http://localhost');
    v = u.searchParams.get('v') || (req.query && req.query.v) || '';
  } catch (e) {
    v = (req.query && req.query.v) || '';
  }
  const resultado = await obterLegendasYoutube(v);
  res.statusCode = 200;
  res.end(JSON.stringify(resultado));
}

module.exports = handler;
module.exports.obterLegendasYoutube = obterLegendasYoutube;
module.exports.extrairId = extrairId;
