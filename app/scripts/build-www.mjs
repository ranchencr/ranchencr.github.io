// Copies the site's light files into app/www. Photos are NOT bundled:
// they load from the site's CDN (IMG) and stay in the phone's cache.
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const site = path.resolve(here, '../..'), www = path.resolve(here, '../www');
const IMG = process.env.IMG_BASE || 'https://ranchencr.github.io/';
fs.rmSync(www, { recursive: true, force: true }); fs.mkdirSync(www, { recursive: true });
for (const d of ['fonts', 'lib', 'icons']) fs.cpSync(path.join(site, d), path.join(www, d), { recursive: true });
fs.copyFileSync(path.join(site, 'world.json'), path.join(www, 'world.json'));
let html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
// photo paths in the data -> absolute CDN URLs
const n = (html.match(/"images\//g) || []).length;
html = html.replaceAll('"images/', `"${IMG}images/`);
// no service worker inside the app (WKWebView custom scheme); mark the app for CSS/JS tweaks
html = html.replace('<html lang="zh-CN">', '<html lang="zh-CN" class="app">');
fs.writeFileSync(path.join(www, 'index.html'), html);
console.log(`www ready: ${n} photo paths -> ${IMG}images/`);
