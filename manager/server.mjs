// App Manager: a local window for editing apps.json and publishing it (git push → Vercel redeploys).
// Run with MANAGE-APPS.cmd. Listens on 127.0.0.1 only.
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { loadApp } from '../lib/releases.js';

const root = new URL('../', import.meta.url);
const appsFile = new URL('apps.json', root);
const git = (...args) => new Promise(resolve => execFile('git', args, { cwd: root }, (err, stdout, stderr) => resolve({ ok: !err, out: (stdout + stderr).trim() })));
const send = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
const body = req => new Promise((resolve, reject) => { const c = []; let n = 0; req.on('data', d => { n += d.length; if (n > 5e6) reject(new Error('Too large')); else c.push(d); }); req.on('end', () => resolve(Buffer.concat(c))); req.on('error', reject); });

// "https://github.com/owner/repo/releases" or "owner/repo" → "owner/repo"
export function repoFrom(input) {
  const s = String(input || '').trim().replace(/\.git$/, '');
  const m = s.match(/^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([\w.-]+)\/([\w.-]+)(?:[/?#].*)?$/i);
  return m && !/^https?:/i.test(m[1]) ? `${m[1]}/${m[2]}` : null;
}

function check(entry, all) {
  if (!entry || typeof entry !== 'object') return 'Invalid app.';
  if (!/^[a-z0-9-]+$/.test(entry.id || '')) return `"${entry.name || '?'}": ID must use lowercase letters, numbers and dashes.`;
  if (all.filter(a => a.id === entry.id).length > 1) return `ID "${entry.id}" is used twice.`;
  if (!entry.name?.trim()) return `"${entry.id}": name is required.`;
  if (entry.repo && !/^[\w.-]+\/[\w.-]+$/.test(entry.repo)) return `"${entry.name}": repository must look like owner/repo.`;
  if (entry.assetPattern) try { new RegExp(entry.assetPattern); } catch { return `"${entry.name}": installer pattern is not a valid regular expression.`; }
  return null;
}

async function inspect(url) {
  const repo = repoFrom(url);
  if (repo) {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'AppShelf-Manager' };
    const r = await fetch(`https://api.github.com/repos/${repo}`, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!r?.ok) return { error: r?.status === 404 ? `GitHub repository ${repo} was not found, or it is private.` : 'Could not reach GitHub. Check the internet connection.' };
    const meta = await r.json();
    return { kind: 'repo', repo: meta.full_name, name: meta.name, description: meta.description || '', private: meta.private };
  }
  return { kind: 'link' };
}

const port = Number(process.env.PORT || 4123);
const server = http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const self = `http://127.0.0.1:${server.address().port}`;
  // Block other websites from driving this local server (CSRF / DNS rebinding).
  if (req.headers.host !== self.slice(7) || (req.method !== 'GET' && req.headers.origin !== self)) return send(res, 403, { error: 'Forbidden' });
  try {
    if (pathname === '/' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(await readFile(new URL('index.html', import.meta.url))); }
    if (/^\/public\/[\w-]+\.(png|jpe?g|svg|webp)$/i.test(pathname)) { res.writeHead(200, { 'Content-Type': pathname.endsWith('.svg') ? 'image/svg+xml' : 'image/' + pathname.split('.').pop().replace('jpg', 'jpeg') }); return res.end(await readFile(new URL(pathname.slice(1), root))); }
    if (pathname === '/api/apps' && req.method === 'GET') return send(res, 200, JSON.parse(await readFile(appsFile, 'utf8')));
    if (pathname === '/api/apps' && req.method === 'PUT') {
      const apps = JSON.parse(await body(req));
      if (!Array.isArray(apps)) return send(res, 400, { error: 'Expected a list of apps.' });
      for (const a of apps) { const e = check(a, apps); if (e) return send(res, 400, { error: e }); }
      await writeFile(appsFile, JSON.stringify(apps, null, 2) + '\n');
      return send(res, 200, { ok: true });
    }
    if (pathname === '/api/inspect') return send(res, 200, await inspect(searchParams.get('url')));
    // Same pipeline the live site uses, so the preview shows exactly what visitors will get.
    if (pathname === '/api/preview' && req.method === 'POST') {
      const app = await loadApp(JSON.parse(await body(req)));
      return send(res, 200, { status: app.status, message: app.message, release: app.releases[0] || null });
    }
    if (pathname === '/api/logo' && req.method === 'POST') {
      const name = searchParams.get('name') || '';
      if (!/^[a-z0-9-]+\.(png|jpe?g|svg|webp)$/i.test(name)) return send(res, 400, { error: 'Invalid logo file name.' });
      await writeFile(new URL(`public/${name}`, root), await body(req));
      return send(res, 200, { path: `/${name}` });
    }
    if (pathname === '/api/status') {
      const s = await git('status', '--porcelain', '--', 'apps.json', 'public');
      return send(res, 200, { ok: s.ok, changes: s.ok ? s.out.split('\n').filter(Boolean) : [], out: s.ok ? '' : s.out });
    }
    if (pathname === '/api/publish' && req.method === 'POST') {
      const { message } = JSON.parse(await body(req) || '{}');
      let r = await git('add', '--', 'apps.json', 'public');
      if (r.ok) r = await git('commit', '-m', String(message || 'Update app catalog').slice(0, 200), '--', 'apps.json', 'public');
      if (!r.ok && /nothing (added )?to commit|no changes added/i.test(r.out)) return send(res, 200, { ok: true, out: 'Nothing new to publish.' });
      if (r.ok) r = await git('push');
      return send(res, r.ok ? 200 : 500, { ok: r.ok, out: r.out });
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) { send(res, 500, { error: e.message }); }
});

if (import.meta.main) server.listen(port, '127.0.0.1');
server.on('error', e => { if (e.code === 'EADDRINUSE') server.listen(0, '127.0.0.1'); else throw e; });
server.on('listening', () => {
  const url = `http://127.0.0.1:${server.address().port}`;
  console.log(`App Manager running at ${url}\nClose this window to quit.`);
  if (process.env.NO_OPEN) return;
  const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  if (edge) spawn(edge, [`--app=${url}`, '--window-size=1280,820'], { detached: true, stdio: 'ignore' }).unref();
  else spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
});
