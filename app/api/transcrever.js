/* POST /api/transcrever — transcreve áudio/vídeo curto (WhatsApp .ogg/.mp3/.wav/.m4a)
   para legendas com tempo [{ ini, fim, texto }].
   Suporta automaticamente: GROQ_API_KEY (Whisper Turbo), OPENAI_API_KEY (Whisper-1),
   DEEPGRAM_API_KEY (Nova-2) ou GEMINI_API_KEY (Gemini 2.0 Flash).                */
'use strict';

const MAX_BYTES = 4500000;
const TEMPO_LIMITE = 25000;

async function lerCorpoJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((ok, falha) => {
    const pedacos = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > MAX_BYTES) { falha(new Error('grande')); req.destroy(); return; }
      pedacos.push(c);
    });
    req.on('end', () => {
      try { ok(JSON.parse(Buffer.concat(pedacos).toString('utf8') || '{}')); } catch (e) { ok({}); }
    });
    req.on('error', falha);
  });
}

function cuesDeTextoSimples(texto) {
  const frases = String(texto || '').split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  let t = 0.2;
  return frases.map((f) => {
    const dur = Math.max(2.2, Math.min(6.0, f.split(/\s+/).length * 0.48));
    const c = { ini: Math.round(t * 10) / 10, fim: Math.round((t + dur) * 10) / 10, texto: f };
    t += dur + 0.2;
    return c;
  });
}

async function transcreverWhisper(url, key, model, buf, mime, nome, signal) {
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type: mime || 'audio/wav' }), nome || 'audio.wav');
  fd.append('model', model);
  fd.append('language', 'pt');
  fd.append('response_format', 'verbose_json');
  const r = await fetch(url, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + key },
    body: fd,
    signal,
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const d = await r.json();
  if (Array.isArray(d.segments) && d.segments.length) {
    return d.segments
      .map(s => ({ ini: Number(s.start) || 0, fim: Math.max((Number(s.start) || 0) + 0.8, Number(s.end) || 2), texto: String(s.text || '').trim() }))
      .filter(s => s.texto);
  }
  return cuesDeTextoSimples(d.text || '');
}

async function transcreverDeepgram(key, buf, mime, signal) {
  const r = await fetch('https://api.deepgram.com/v1/listen?model=nova-2&language=pt&punctuate=true&utterances=true', {
    method: 'POST',
    headers: { authorization: 'Token ' + key, 'content-type': mime || 'audio/wav' },
    body: buf,
    signal,
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const d = await r.json();
  const utts = d?.results?.utterances;
  if (Array.isArray(utts) && utts.length) {
    return utts.map(u => ({
      ini: Number(u.start) || 0,
      fim: Math.max((Number(u.start) || 0) + 0.8, Number(u.end) || 2),
      texto: String(u.transcript || '').trim(),
    })).filter(u => u.texto);
  }
  const alt = d?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '';
  return cuesDeTextoSimples(alt);
}

async function transcreverGemini(key, base64, mime, signal) {
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=' + encodeURIComponent(key), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: 'Transcreve este áudio em português de forma clara e fiel, separado em frases curtas. Devolve apenas a transcrição.' },
          { inline_data: { mime_type: mime || 'audio/wav', data: base64 } },
        ],
      }],
    }),
    signal,
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const d = await r.json();
  const txt = d?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return cuesDeTextoSimples(txt);
}

async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, motivo: 'Método não permitido.' }));
    return;
  }

  const groqKey = process.env.GROQ_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const dgKey = process.env.DEEPGRAM_API_KEY;
  const gemKey = process.env.GEMINI_API_KEY;
  if (!groqKey && !openaiKey && !dgKey && !gemKey) {
    res.statusCode = 503;
    res.end(JSON.stringify({ ok: false, motivo: 'sem_chave' }));
    return;
  }

  let body;
  try { body = await lerCorpoJson(req); } catch (e) {
    res.statusCode = 413;
    res.end(JSON.stringify({ ok: false, motivo: 'Áudio demasiado grande (máximo ~3 MB por pedido).' }));
    return;
  }

  const b64 = String(body.audioBase64 || '').replace(/^data:[^;]+;base64,/, '');
  const mime = String(body.mime || 'audio/wav');
  const nome = String(body.nome || 'audio.wav');
  if (!b64 || b64.length < 32) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, motivo: 'Áudio inválido.' }));
    return;
  }

  const buf = Buffer.from(b64, 'base64');
  const ctrl = new AbortController();
  const relogio = setTimeout(() => ctrl.abort(), TEMPO_LIMITE);
  try {
    let cues = [];
    let motor = '';
    if (groqKey) {
      motor = 'Groq Whisper';
      cues = await transcreverWhisper('https://api.groq.com/openai/v1/audio/transcriptions', groqKey, 'whisper-large-v3-turbo', buf, mime, nome, ctrl.signal);
    } else if (openaiKey) {
      motor = 'OpenAI Whisper';
      cues = await transcreverWhisper('https://api.openai.com/v1/audio/transcriptions', openaiKey, 'whisper-1', buf, mime, nome, ctrl.signal);
    } else if (dgKey) {
      motor = 'Deepgram Nova-2';
      cues = await transcreverDeepgram(dgKey, buf, mime, ctrl.signal);
    } else {
      motor = 'Gemini Audio';
      cues = await transcreverGemini(gemKey, b64, mime, ctrl.signal);
    }
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: cues.length > 0, motor, cues }));
  } catch (e) {
    res.statusCode = 502;
    res.end(JSON.stringify({ ok: false, motivo: 'Erro na transcrição automática (' + e.message + ').' }));
  } finally {
    clearTimeout(relogio);
  }
}

module.exports = handler;
