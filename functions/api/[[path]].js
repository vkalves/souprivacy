// Cloudflare Pages Function — Proxy transparente para AWS API Gateway (/api/*)
const DEFAULT_AWS_API_URL = 'https://f0g7w91er3.execute-api.us-east-2.amazonaws.com';

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      }
    });
  }

  const base = (env.AWS_API_URL || DEFAULT_AWS_API_URL).replace(/\/+$/, '');
  const url = new URL(request.url);
  const targetUrl = `${base}${url.pathname}${url.search}`;

  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);
  const auth = request.headers.get('authorization');
  if (auth) headers.set('Authorization', auth);
  const accept = request.headers.get('accept');
  if (accept) headers.set('Accept', accept);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

  try {
    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined
    });

    const resHeaders = new Headers(upstream.headers);
    resHeaders.set('Access-Control-Allow-Origin', '*');

    return new Response(upstream.body, {
      status: upstream.status,
      headers: resHeaders
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Falha ao comunicar com AWS API.' }), {
      status: 502,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
}
