// Hosting-only packager for the static WebGL build and its classic fallback.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const files = {
  '/': ['play-3d.html', 'text/html; charset=utf-8'],
  '/index.html': ['play-3d.html', 'text/html; charset=utf-8'],
  '/play-3d.html': ['play-3d.html', 'text/html; charset=utf-8'],
  '/stormglass-3d.css': ['stormglass-3d.css', 'text/css; charset=utf-8'],
  '/stormglass-3d.js': ['stormglass-3d.js', 'text/javascript; charset=utf-8'],
  '/assets/vault-stone.jpg': ['assets/vault-stone.jpg', 'image/jpeg', true],
  '/assets/vault-floor.jpg': ['assets/vault-floor.jpg', 'image/jpeg', true],
  '/assets/elemental-mural.jpg': ['assets/elemental-mural.jpg', 'image/jpeg', true],
  '/lib/three.min.js': ['lib/three.min.js', 'text/javascript; charset=utf-8'],
  '/classic.html': ['classic.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/game.js': ['game.js', 'text/javascript; charset=utf-8']
};

const payload = Object.fromEntries(Object.entries(files).map(([route, [file, type, binary=false]]) => [
  route,
  { type, binary, body: binary
    ? fs.readFileSync(path.join(root, file)).toString('base64')
    : fs.readFileSync(path.join(root, file), 'utf8') }
]));

const worker = `const FILES = ${JSON.stringify(payload)};
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const known = FILES[url.pathname];
    const file = known || FILES['/'];
    return new Response(file.body, {
      status: known || url.pathname === '/' ? 200 : 404,
      headers: {
        'content-type': file.type,
        'cache-control': url.pathname === '/' || url.pathname.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin'
      }
    });
  }
};
`;

const out = path.join(root, 'dist', 'server');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.js'), worker);
console.log(`STORMGLASS hosting build: ${Buffer.byteLength(worker).toLocaleString()} bytes`);
