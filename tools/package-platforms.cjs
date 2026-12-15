const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'app');
const files = [
  'index.html', 'styles.css', 'referencias.js', 'dados.js', 'lga.js', 'lga-3d.js',
  'maos.js', 'aoVivo.js', 'cursos.js', 'video.js', 'app.js', 'avatar.js', 'sinal3d.js',
  'vendor/three.min.js', 'vendor/GLTFLoader.js', 'manifest.webmanifest', 'favicon.ico',
  'assets/agatha-mpfb-rig.glb', 'assets/logo-mark.png', 'assets/logo-emblem.png',
  'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-maskable-512.png',
  'assets/biblia.json', 'assets/glossario-extra.json', 'assets/marcacoes.json',
];
const destination = 'android/.build/web/app';
for (const file of files) {
  const srcFile = path.join(source, file);
  if (!fs.existsSync(srcFile)) continue;
  const target = path.join(root, destination, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(srcFile, target);
  const hash = value => crypto.createHash('sha256').update(value).digest('hex');
  if (hash(fs.readFileSync(target)) !== hash(fs.readFileSync(srcFile))) {
    throw new Error('Cópia divergente: ' + target);
  }
}
console.log(destination + ': ' + files.length + ' ficheiros sincronizados com a base web.');

const archive = path.join(source, 'extensao', 'agatha-signer.zip');
fs.mkdirSync(path.dirname(archive), { recursive: true });
const py = 'C:\\Users\\DELL\\AppData\\Roaming\\uv\\python\\cpython-3.12.16-windows-x86_64-none\\python.exe';
const zip = spawnSync(fs.existsSync(py) ? py : 'python', ['-m', 'zipfile', '-c', archive,
  'manifest.json', 'background.js', 'content.js', 'signer.css',
  'icon-192.png', 'icon-512.png', 'README.md'], {
  cwd: path.join(root, 'extension'), encoding: 'utf8',
});
if (zip.status !== 0) throw new Error(zip.stderr || 'Não foi possível criar o ZIP da extensão.');
console.log('Extensão: ' + archive);
