export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const id = String((req.query && req.query.id) || '');
  if (!/^[A-Za-z0-9]{10}$/.test(id)) return res.status(200).json({ error: 'not_found' });

  const r = await fetch(process.env.KV_REST_API_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.KV_REST_API_TOKEN },
    body: JSON.stringify(['GET', 'bazi:v2:' + id]),
  });
  const data = await r.json();
  if (!r.ok) return res.status(502).json({ error: 'load_failed' });
  if (!data.result) return res.status(200).json({ error: 'not_found' });

  const record = JSON.parse(data.result);
  if (record.expireAt && Date.now() > record.expireAt) {
    return res.status(200).json({ error: 'expired', expireDays: record.expireDays });
  }
  return res.status(200).json(record);
}
