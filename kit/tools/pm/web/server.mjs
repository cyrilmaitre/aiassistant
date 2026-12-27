// `pm serve`: a read-only local HTTP server (GET only, listening on 127.0.0.1 only; --allow-host names
// the extra host names it answers, e.g. the Tailscale name published by `tailscale serve`).
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { MAIN_REF, settings } from '../config.mjs';
import { PmError } from '../pmerror.mjs';
import { gitSource } from '../source.mjs';
import { vocab } from '../vocab.mjs';
import { renderCard, renderDirectory } from './directory.mjs';
import { renderFollowUp } from './followup.mjs';
import { renderGraph } from './graph.mjs';
import { renderHome } from './home.mjs';
import { renderIdeas } from './ideaspage.mjs';
import { renderLot } from './lotpage.mjs';
import { createStore } from './snapshot.mjs';

export const DEFAULT_PORT = settings.port;
const HOST = '127.0.0.1';
const STATIC = {
  '/static/client.js': ['client.js', 'text/javascript; charset=utf-8'],
  '/static/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/static/answers-format.mjs': ['../../answers-format.mjs', 'text/javascript; charset=utf-8'],
};

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...extra });
  res.end(body);
}

const html = (res, body) => (body === null ? send(res, 404, 'text/plain; charset=utf-8', 'not found') : send(res, 200, 'text/html; charset=utf-8', body));
const json = (res, value) => send(res, 200, 'application/json; charset=utf-8', JSON.stringify(value));

function serveStatic(res, pathname) {
  const entry = STATIC[pathname];
  if (!entry) return false;
  const file = new URL(`./static/${entry[0]}`, import.meta.url);
  send(res, 200, entry[1], readFileSync(file));
  return true;
}

function versionOf(snapshot) {
  return {
    ref: snapshot.ref, commit: snapshot.commit, sha: snapshot.sha, readAt: snapshot.readAt.getTime(),
    fetchOk: snapshot.fetchOk, errors: snapshot.problems?.errorCount ?? 0,
  };
}

function serveRaw(res, ctx, pathname) {
  const snapshot = ctx.store.get();
  const path = decode(pathname.slice('/raw/'.length));
  if (path === null) return send(res, 400, 'text/plain; charset=utf-8', 'bad request');
  const known = [...(snapshot.repo?.oldLotFiles ?? []), ...(snapshot.repo?.oldIdeaFiles ?? []), ...snapshot.rawFiles.keys()];
  const text = known.includes(path) ? gitSource(ctx.root, ctx.ref).readFile(path) : null;
  if (text === null) return send(res, 404, 'text/plain; charset=utf-8', 'not found');
  return send(res, 200, 'text/plain; charset=utf-8', text);
}

/** Decodes a path part; a malformed percent-escape answers 400 (null). */
function decode(text) {
  try { return decodeURIComponent(text); } catch { return null; }
}

function route(req, res, ctx) {
  const url = new URL(req.url, `http://${HOST}`);
  const snapshot = ctx.store.get();
  const opts = { options: { pollMs: ctx.pollMs } };
  const { pathname } = url;
  if (serveStatic(res, pathname)) return;
  if (pathname === '/') return html(res, renderHome(snapshot, { type: url.searchParams.get('type'), ...opts }));
  if (pathname === '/ideas') return html(res, renderIdeas(snapshot, opts));
  if (pathname === '/follow-up') {
    const { searchParams: q } = url;
    return html(res, renderFollowUp(snapshot, { project: q.get('project'), owner: q.get('owner'), all: q.get('all') === '1', ...opts }));
  }
  if (pathname === '/directory') return html(res, renderDirectory(snapshot, { query: url.searchParams.get('q') ?? '', stale: url.searchParams.get('stale') === '1', ...opts }));
  if (pathname.startsWith('/directory/')) {
    const [kind, name] = pathname.slice('/directory/'.length).split('/').map(decode);
    return kind === null || name === null ? send(res, 400, 'text/plain; charset=utf-8', 'bad request') : html(res, renderCard(snapshot, kind, name, opts));
  }
  if (pathname === '/graph') return html(res, renderGraph(snapshot, { showDone: url.searchParams.get('done') === '1', ...opts }));
  if (pathname.startsWith('/lot/')) {
    const id = decode(pathname.slice(5));
    return id === null ? send(res, 400, 'text/plain; charset=utf-8', 'bad request') : html(res, renderLot(snapshot, id, opts));
  }
  if (pathname.startsWith('/raw/')) return serveRaw(res, ctx, pathname);
  if (pathname === '/api/version') return json(res, versionOf(snapshot));
  if (pathname === '/api/targets') return json(res, snapshot.targets);
  if (pathname === '/api/words') return json(res, { answers: vocab.answers, ui: vocab.ui });
  return send(res, 404, 'text/plain; charset=utf-8', 'not found');
}

// A host name given to --allow-host: letters, digits, dots and dashes, never a wildcard nor "all".
const HOST_NAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;
const REFUSED_NAMES = new Set(['all', 'any', 'tous', '0.0.0.0']);

/** Validates the --allow-host list (lowercased). A wildcard or "all" is refused: the list names each host. */
export function parseAllowedHosts(values) {
  const names = values.flatMap((v) => String(v).split(',')).map((n) => n.trim().toLowerCase()).filter(Boolean);
  for (const name of names) {
    if (REFUSED_NAMES.has(name) || !HOST_NAME.test(name)) {
      throw new PmError(`--allow-host ${name}: give a host name (e.g. desk.tail1234.ts.net), never a wildcard nor "all"`);
    }
  }
  return names;
}

/**
 * DNS rebinding: only the loopback names with the port we listen on are served, plus the names
 * of --allow-host (with any port: `tailscale serve` forwards the name it published).
 */
function hostAllowed(req, allowedHosts) {
  const port = req.socket.localPort;
  const host = String(req.headers.host ?? '').toLowerCase();
  if ([`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) return true;
  const name = host.replace(/:\d+$/, '');
  return allowedHosts.includes(name);
}

function handler(ctx) {
  return (req, res) => {
    if (!hostAllowed(req, ctx.allowedHosts)) return send(res, 403, 'text/plain; charset=utf-8', 'forbidden host');
    if (req.method !== 'GET') return send(res, 405, 'text/plain; charset=utf-8', 'method not allowed', { allow: 'GET' });
    try {
      return route(req, res, ctx);
    } catch (e) {
      console.error(e);
      return send(res, 500, 'text/plain; charset=utf-8', 'internal error');
    }
  };
}

/**
 * Starts the server. Resolves with { server, port, close }. A busy port is an error: no other port is tried.
 * `ref` is the only source of data: nothing is read from the working tree.
 */
export function startServer({ root, ref = MAIN_REF, port = DEFAULT_PORT, fetch = true, refreshMs = 60000, pollMs = 15000, allowedHosts = [] }) {
  const store = createStore({ root, ref, fetch });
  const server = createServer(handler({ store, root, ref, pollMs, allowedHosts: parseAllowedHosts(allowedHosts) }));
  return new Promise((resolve, reject) => {
    server.once('error', (e) => reject(e.code === 'EADDRINUSE'
      ? new PmError(`port ${port} is already in use (no other port is tried): stop the other server or use --port`)
      : e));
    server.listen(port, HOST, () => {
      const timer = setInterval(() => store.refresh(), refreshMs);
      const close = () => new Promise((done) => { clearInterval(timer); server.close(done); server.closeAllConnections?.(); });
      resolve({ server, port: server.address().port, close, store });
    });
  });
}
