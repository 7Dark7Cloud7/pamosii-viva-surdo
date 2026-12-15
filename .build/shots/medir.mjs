const list = await (await fetch('http://127.0.0.1:9333/json/list')).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params={}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({id:i, method, params})); });
await new Promise(r => ws.addEventListener('open', r));
const expr = `(() => {
  const out = { iw: innerWidth, ih: innerHeight, dpr: devicePixelRatio,
    docW: document.documentElement.scrollWidth, bodyW: document.body.scrollWidth,
    htmlOverflow: getComputedStyle(document.documentElement).overflowX,
    bodyOverflow: getComputedStyle(document.body).overflowX };
  const wide = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.right > innerWidth + 1 && r.width > 0) wide.push({ tag: el.tagName, cls: (el.className.baseVal ?? el.className ?? '').toString().slice(0,40), right: Math.round(r.right), w: Math.round(r.width) });
  }
  out.wide = wide.slice(0, 15);
  out.main = (() => { const m = document.querySelector('main'); if (!m) return null; const r = m.getBoundingClientRect(); return { left: Math.round(r.left), width: Math.round(r.width), pad: getComputedStyle(m).padding }; })();
  return out;
})()`;
const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(JSON.stringify(res.result.result.value, null, 2));
ws.close();
