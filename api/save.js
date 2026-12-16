import crypto from 'node:crypto';

function authorized(req) {
  const expected = process.env.ADMIN_PASSWORD || '';
  let given = '';
  try { given = decodeURIComponent(req.headers['x-admin-password'] || ''); } catch (e) {}
  const h = (s) => crypto.createHash('sha256').update(s).digest();
  return expected.length >= 8 && crypto.timingSafeEqual(h(given), h(expected));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!authorized(req)) return res.status(401).json({ error: 'unauthorized' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  const days = [0, 3, 7, 30].includes(body.expireDays) ? body.expireDays : 3;
  if (!body.payload) return res.status(400).json({ error: 'no_payload' });
  const record = { ...body.payload, v: 2, expireDays: days, expireAt: days ? Date.now() + days * 86400000 : 0 };
  const value = JSON.stringify(record);
  if (value.length > 100000) return res.status(413).json({ error: 'too_large' });

  const id = crypto.randomBytes(8).toString('base64url').replace(/[-_]/g, 'x').slice(0, 10);
  const cmd = ['SET', 'bazi:v2:' + id, value];
  // 過期後多留 30 天，才能顯示「已過期」而不是「找不到」
  if (days) cmd.push('EX', (days + 30) * 86400);
  const r = await fetch(process.env.KV_REST_API_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.KV_REST_API_TOKEN },
    body: JSON.stringify(cmd),
  });
  const data = await r.json();
  if (!r.ok || data.result !== 'OK') return res.status(502).json({ error: 'save_failed' });
  return res.status(200).json({ id });
}
