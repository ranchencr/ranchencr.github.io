// app/www = 用户平台：打开就是“我的页面”（mine.html），+ 进入编辑（make.html）。
// index.html（Ran 的网站）只作为版式模板拷成 template.html；照片都存在用户手机里或云上。
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const site = path.resolve(here, '../..'), www = path.resolve(here, '../www');
fs.rmSync(www, { recursive: true, force: true }); fs.mkdirSync(www, { recursive: true });
for (const d of ['fonts', 'lib', 'icons']) fs.cpSync(path.join(site, d), path.join(www, d), { recursive: true });
for (const f of ['world.json', 'places.json', 'make.html', 'manifest.webmanifest']) fs.copyFileSync(path.join(site, f), path.join(www, f));
// 模板：去掉 Ran 自己的数据，只留版式
let t = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
const i = t.indexOf('const D='), j = t.indexOf('\n', i);
t = t.slice(0, i) + 'const D={"words":[],"photos":[],"locs":{},"lines":[]};' + t.slice(j);
t = t.replace(/<script>if\('serviceWorker'[^<]*<\/script>\n?/, '');
fs.writeFileSync(path.join(www, 'template.html'), t);
fs.writeFileSync(path.join(www, 'mine.html'), fs.readFileSync(path.join(site, 'mine.html'), 'utf8').replace("fetch('index.html'", "fetch('template.html'"));
fs.writeFileSync(path.join(www, 'index.html'), '<!DOCTYPE html><meta charset="utf-8"><script>location.replace("mine.html")</script>');
console.log('www ready (template', (t.length / 1024 | 0) + 'KB)');
