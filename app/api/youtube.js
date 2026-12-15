/* GET /api/youtube?v=<id_ou_url>
   Extrai legendas/transcrição pública de um vídeo do YouTube para sincronizar
   a sinalizadora 3D no modo Vídeos e Filmes.                               */
'use strict';

const MAX_FALAS = 1200;
const TEMPO_LIMITE = 12000;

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
    const dur = Math.max(0.5, (Number(ev.dDurationMs) || 2400) / 1000);
    out.push({ ini, fim: ini + dur, texto });
    if (out.length >= MAX_FALAS) break;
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
    const dur = Math.max(0.5, d ? Number(d[1]) : 2.5);
    const texto = decodificarEntidades(m[2]);
    if (!texto) continue;
    out.push({ ini, fim: ini + dur, texto });
    if (out.length >= MAX_FALAS) break;
  }
  return out;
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

async function obterLegendasYoutube(entrada) {
  const id = extrairId(entrada);
  if (!id) return { ok: false, motivo: 'Link ou ID do YouTube inválido.' };

  const ctrl = new AbortController();
  const relogio = setTimeout(() => ctrl.abort(), TEMPO_LIMITE);
  try {
    const resp = await fetch('https://www.youtube.com/watch?v=' + id + '&hl=pt', {
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'accept-language': 'pt-PT,pt;q=0.9,en;q=0.7',
      },
      signal: ctrl.signal,
    });
    if (!resp.ok) return { ok: false, id, motivo: 'O YouTube recusou o pedido (' + resp.status + ').' };
    const html = await resp.text();
    const tituloM = html.match(/<title>([^<]+)<\/title>/i);
    const title = tituloM ? decodificarEntidades(tituloM[1].replace(/\s*-\s*YouTube\s*$/i, '')) : 'Vídeo do YouTube';

    const capM = html.match(/"captionTracks"\s*:\s*(\[[\s\S]*?\])\s*,\s*"/);
    if (!capM) {
      return { ok: false, id, title, motivo: 'Este vídeo não tem legendas ou transcrição pública no YouTube.' };
    }
    let tracks;
    try { tracks = JSON.parse(capM[1]); } catch (e) { tracks = []; }
    const escolha = escolherFaixa(tracks);
    if (!escolha || !escolha.track || !escolha.track.baseUrl) {
      return { ok: false, id, title, motivo: 'Nenhuma faixa de legendas legível foi encontrada.' };
    }

    let url = escolha.track.baseUrl + '&fmt=json3';
    if (escolha.traduzida && escolha.track.isTranslatable) url += '&tlang=pt';

    const subResp = await fetch(url, { signal: ctrl.signal });
    if (!subResp.ok) return { ok: false, id, title, motivo: 'Falha ao descarregar as legendas (' + subResp.status + ').' };
    const corpo = await subResp.text();

    let cues = [];
    if (corpo.trim().startsWith('{')) {
      try { cues = parseJson3(JSON.parse(corpo)); } catch (e) { cues = []; }
    }
    if (!cues.length) cues = parseXml(corpo);
    if (!cues.length) {
      return { ok: false, id, title, motivo: 'As legendas deste vídeo vieram vazias.' };
    }

    return {
      ok: true,
      id,
      title,
      lang: escolha.traduzida ? 'pt (traduzida)' : (escolha.track.languageCode || 'pt'),
      cues,
    };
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
