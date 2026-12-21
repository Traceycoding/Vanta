const express = require('express');
const dns = require('node:dns').promises;
const net = require('node:net');
const ipaddr = require('ipaddr.js');
const { URL } = require('node:url');

const app = express();
const PORT = process.env.PORT || 10000;
app.disable('x-powered-by');
app.use(express.static('public'));

const blockedHosts = new Set(['localhost', 'localhost.localdomain', 'metadata.google.internal']);
function isPublicIp(value) {
  if (!ipaddr.isValid(value)) return false;
  const range = ipaddr.parse(value).range();
  return range === 'unicast';
}
async function validateDestination(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error('Enter a valid URL.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only HTTP and HTTPS websites are supported.');
  if (url.username || url.password) throw new Error('URLs containing login credentials are not allowed.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (blockedHosts.has(host) || host.endsWith('.localhost') || host.endsWith('.local')) throw new Error('That destination is not allowed.');
  if (net.isIP(host)) {
    if (!isPublicIp(host)) throw new Error('Private or reserved network addresses are blocked.');
  } else {
    let records;
    try { records = await dns.lookup(host, { all: true, verbatim: true }); }
    catch { throw new Error('The website hostname could not be resolved.'); }
    if (!records.length || records.some(r => !isPublicIp(r.address))) throw new Error('Private or reserved network destinations are blocked.');
  }
  return url;
}

const hits = new Map();
app.use('/proxy', (req, res, next) => {
  const key = req.ip;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter(t => now - t < 60_000);
  if (recent.length >= 30) return res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
  recent.push(now); hits.set(key, recent); next();
});

app.get('/proxy', async (req, res) => {
  try {
    if (typeof req.query.url !== 'string') return res.status(400).json({ error: 'Add a website URL first.' });
    const target = await validateDestination(req.query.url);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let upstream;
    try {
      upstream = await fetch(target, {
        redirect: 'manual', signal: controller.signal,
        headers: { 'user-agent': 'VantaPreview/0.1 (+web content viewer)', 'accept': 'text/html, text/plain;q=0.9' }
      });
    } finally { clearTimeout(timeout); }
    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      const location = upstream.headers.get('location');
      if (!location) return res.status(502).send('The destination returned an invalid redirect.');
      const next = new URL(location, target).href;
      await validateDestination(next);
      return res.redirect(302, `/proxy?url=${encodeURIComponent(next)}`);
    }
    const type = upstream.headers.get('content-type') || '';
    if (!type.includes('text/html') && !type.includes('text/plain')) {
      return res.status(415).send('Vanta preview currently supports HTML and plain-text pages only.');
    }
    const body = await upstream.text();
    if (body.length > 1_500_000) return res.status(413).send('This page is too large for the Vanta preview.');
    if (type.includes('text/plain')) return res.type('text/plain').send(body);
    const base = `<base href="${target.href.replace(/"/g, '&quot;')}">`;
    const safeBody = body.replace(/<head(\s[^>]*)?>/i, match => `${match}${base}`);
    res.set('Content-Security-Policy', "default-src 'self' data: blob:; img-src https: http: data:; style-src 'unsafe-inline' https: http:; script-src 'none'; frame-ancestors 'none'");
    res.type('text/html').send(safeBody);
  } catch (error) {
    const status = error.name === 'AbortError' ? 504 : 400;
    res.status(status).send(`<main style="font:16px system-ui;padding:2rem"><h2>Vanta couldn't load that page</h2><p>${String(error.message || 'Request failed').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}</p><a href="/">Back to Vanta</a></main>`);
  }
});

app.get('/health', (_req, res) => res.json({ ok: true, service: 'vanta' }));
app.listen(PORT, '0.0.0.0', () => console.log(`Vanta listening on ${PORT}`));
