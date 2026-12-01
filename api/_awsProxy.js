// Proxy transparente para AWS API Gateway
const DEFAULT_AWS_API_URL = 'https://f0g7w91er3.execute-api.us-east-2.amazonaws.com';

export async function forwardToAwsIfSet(req, res) {
  const base = (process.env.AWS_API_URL || DEFAULT_AWS_API_URL).replace(/\/+$/, '');
  if (!base) return false;

  try {
    const targetUrl = `${base}${req.url}`;
    const headers = { 'Content-Type': 'application/json' };
    if (req.headers.authorization) headers.Authorization = req.headers.authorization;

    const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
    const body = hasBody && req.body !== undefined
      ? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body))
      : undefined;

    const r = await fetch(targetUrl, { method: req.method, headers, body });
    const text = await r.text();
    res.status(r.status);
    res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
    res.send(text);
    return true;
  } catch (err) {
    res.status(502).json({ error: 'Falha ao comunicar com AWS API.' });
    return true;
  }
}
