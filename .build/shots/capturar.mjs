import fs from 'node:fs';
const [url, width, height, dpr, mobile, out] = process.argv.slice(2);
const list = await (await fetch('http://127.0.0.1:9333/json/list')).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params={}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({id:i, method, params})); });
await new Promise(r => ws.addEventListener('open', r));
await send('Emulation.setDeviceMetricsOverride', { width: +width, height: +height, deviceScaleFactor: +dpr, mobile: mobile === '1' });
await send('Page.enable');
await send('Page.navigate', { url });
await new Promise(r => setTimeout(r, 1800));
const expr = `(() => {
  const wide = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.right > innerWidth + 1 && r.width > 0) wide.push({ tag: el.tagName, cls: (el.className.baseVal ?? el.className ?? '').toString().slice(0,40), right: Math.round(r.right), w: Math.round(r.width) });
  }
  const alvos = [...document.querySelectorAll('button,a,summary,input,select')].map(el => { const r = el.getBoundingClientRect(); return r.width && r.height ? Math.min(Math.round(r.width), Math.round(r.height)) : null; }).filter(Boolean);
  return { iw: innerWidth, ih: innerHeight, dpr: devicePixelRatio, docW: document.documentElement.scrollWidth,
    overflow: document.documentElement.scrollWidth > innerWidth, wide: wide.slice(0,10),
    menorAlvo: Math.min(...alvos), alvos: alvos.length };
})()`;
const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(JSON.stringify(res.result.result.value));
const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log('saved', out, fs.statSync(out).size);
ws.close();
