import crypto from 'node:crypto';

export const config = { maxDuration: 60 };

function authorized(req) {
  const expected = process.env.ADMIN_PASSWORD || '';
  let given = '';
  try { given = decodeURIComponent(req.headers['x-admin-password'] || ''); } catch (e) {}
  const h = (s) => crypto.createHash('sha256').update(s).digest();
  return expected.length >= 8 && crypto.timingSafeEqual(h(given), h(expected));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if ((process.env.ADMIN_PASSWORD || '').length < 8) return res.status(500).json({ error: 'ADMIN_PASSWORD 未設定或少於 8 碼' });
  if (!authorized(req)) {
    await new Promise((r) => setTimeout(r, 800));
    return res.status(401).json({ error: 'unauthorized' });
  }
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  if (body.check) return res.status(200).json({ ok: true });
  if (typeof body.prompt !== 'string' || !body.prompt || body.prompt.length > 4000) {
    return res.status(400).json({ error: 'bad_prompt' });
  }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 3000,
      thinking: { type: 'between_tools' },
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: body.prompt }],
    }),
  });
  const data = await r.json();
  if (!r.ok) {
    console.error('Anthropic API error', data);
    return res.status(502).json({ error: (data.error && data.error.message) || 'API 錯誤 ' + r.status });
  }
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  if (!text || data.stop_reason === 'max_tokens') return res.status(502).json({ error: '解析內容不完整，請重試' });
  return res.status(200).json({ text });
}
