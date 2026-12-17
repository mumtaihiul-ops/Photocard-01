// Vercel / Netlify-style serverless function (Node 18+, no dependencies)
// GET /api/fetch?url=<news link>   -> { title, image, site }
// GET /api/fetch?img=<image url>   -> image bytes (same-origin proxy, avoids CORS when exporting PNG)

const dns = require('dns').promises;
const net = require('net');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    return l === '::1' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80') || l.startsWith('::ffff:127.') || l.startsWith('::ffff:10.') || l.startsWith('::ffff:192.168.');
  }
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

async function assertPublic(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('লিংকটি সঠিক নয়'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('শুধু http/https লিংক চলবে');
  const { address } = await dns.lookup(u.hostname);
  if (isPrivateIp(address)) throw new Error('এই লিংক ব্যবহার করা যাবে না');
  return u;
}

function decode(s = '') {
  return s
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .trim();
}

function meta(html, keys) {
  for (const key of keys) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, 'i');
    const m = html.match(re1) || html.match(re2);
    if (m && m[1]) return decode(m[1]);
  }
  return '';
}

async function getPage(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'bn,en;q=0.8' }, redirect: 'follow' });
  if (!r.ok) throw new Error('পেজ আনা যায়নি (' + r.status + ')');
  const buf = Buffer.from(await r.arrayBuffer());
  return buf.subarray(0, 1_500_000).toString('utf8');
}

module.exports = async (req, res) => {
  try {
    const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);

    if (q.img) {
      const u = await assertPublic(q.img);
      const r = await fetch(u, { headers: { 'User-Agent': UA, Referer: u.origin } });
      if (!r.ok) throw new Error('ছবি আনা যায়নি');
      const type = r.headers.get('content-type') || 'image/jpeg';
      if (!type.startsWith('image/')) throw new Error('এটি ছবি নয়');
      res.setHeader('Content-Type', type);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.status(200).send(Buffer.from(await r.arrayBuffer()));
    }

    if (!q.url) throw new Error('url দিন');
    const u = await assertPublic(q.url);
    const html = await getPage(u);

    let title = meta(html, ['og:title', 'twitter:title']);
    if (!title) {
      const t = html.match(/<title[^>]*>([^<]*)<\/title>/i);
      title = t ? decode(t[1]) : '';
    }
    let image = meta(html, ['og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']);
    if (image) image = new URL(image, u).href;
    const site = meta(html, ['og:site_name']) || u.hostname;

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ title, image, site });
  } catch (e) {
    return res.status(400).json({ error: e.message || 'কিছু একটা সমস্যা হয়েছে' });
  }
};
