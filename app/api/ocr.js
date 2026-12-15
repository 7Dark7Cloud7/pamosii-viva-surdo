/* POST /api/ocr — lê texto de legendas visíveis numa faixa recortada do vídeo.
   Só corre quando OPENROUTER_API_KEY está configurada no ambiente da Vercel;
   sem chave responde 503 sem inventar nada.                                */
'use strict';

const URL = 'https://openrouter.ai/api/v1/chat/completions';
const MAX_BYTES = 240000;
const TEMPO_LIMITE = 10000;

async function lerCorpoJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((ok, falha) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > MAX_BYTES) { falha(new Error('grande')); req.destroy(); }
    });
    req.on('end', () => {
      try { ok(JSON.parse(raw || '{}')); } catch (e) { ok({}); }
    });
    req.on('error', falha);
  });
}

async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, motivo: 'Método não permitido.' }));
    return;
  }
  const chave = process.env.OPENROUTER_API_KEY;
  if (!chave) {
    res.statusCode = 503;
    res.end(JSON.stringify({ ok: false, motivo: 'sem_chave' }));
    return;
  }

  let body;
  try { body = await lerCorpoJson(req); } catch (e) {
    res.statusCode = 413;
    res.end(JSON.stringify({ ok: false, motivo: 'Imagem demasiado grande.' }));
    return;
  }

  const imagem = String(body.imagem || '');
  if (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(imagem) || imagem.length > MAX_BYTES) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, motivo: 'Imagem inválida.' }));
    return;
  }

  const ctrl = new AbortController();
  const relogio = setTimeout(() => ctrl.abort(), TEMPO_LIMITE);
  try {
    const r = await fetch(URL, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + chave,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_VISION_MODEL || 'google/gemini-2.0-flash-001',
        temperature: 0,
        max_tokens: 90,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: 'Transcreve APENAS a legenda ou texto visível nesta imagem de vídeo. Se não houver texto legível, responde exactamente VAZIO.' },
            { type: 'image_url', image_url: { url: imagem } },
          ],
        }],
      }),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      res.statusCode = 502;
      res.end(JSON.stringify({ ok: false, motivo: 'Erro no modelo OCR (' + r.status + ').' }));
      return;
    }
    const dados = await r.json();
    const txt = (((dados.choices || [])[0] || {}).message || {}).content || '';
    const limpo = String(txt).replace(/\s+/g, ' ').trim();
    const texto = /^VAZIO$/i.test(limpo) ? '' : limpo;
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, texto }));
  } catch (e) {
    res.statusCode = 504;
    res.end(JSON.stringify({ ok: false, motivo: 'Tempo limite no scan OCR.' }));
  } finally {
    clearTimeout(relogio);
  }
}

module.exports = handler;
