// Cloudflare Pages Function — Roteamento PIX por pasta + Proxy transparente para AWS API Gateway (/api/*)
const DEFAULT_AWS_API_URL = 'https://f0g7w91er3.execute-api.us-east-2.amazonaws.com';
const WIINPAY_API_URL = 'https://api-v2.wiinpay.com.br/payment/create';

const PLAN_PRICES = {
  mensal: 25.00,
  trimestral: 45.00,
  semestral: 80.00,
  vip: 59.90,
  vipblack: 39.90,
  extra12: 12.00
};

// Chaves WiinPay exclusivas por pasta (também podem ser definidas via env WIINPAY_KEY_<PASTA> no Cloudflare)
const FOLDER_WIINPAY_KEYS = {
  katiasoares: '6827a3b285dcc8a24129d999a5c8264c249bc7730177345aa67fad026e148e31'
};

function jsonResponse(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store'
    }
  });
}

function resolveFolderSlug(body, request) {
  const bodySlug = String(body?.slug || '').trim().toLowerCase();
  if (bodySlug) return bodySlug;
  const referer = request.headers.get('referer') || '';
  try {
    const refPath = new URL(referer).pathname;
    const firstSeg = refPath.split('/').filter(Boolean)[0] || '';
    return firstSeg.toLowerCase();
  } catch {
    return '';
  }
}

function getFolderWiinpayKey(slug, env) {
  if (!slug) return '';
  const envKeyName = `WIINPAY_KEY_${slug.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
  if (env && typeof env[envKeyName] === 'string' && env[envKeyName].trim()) {
    return env[envKeyName].trim();
  }
  return Object.prototype.hasOwnProperty.call(FOLDER_WIINPAY_KEYS, slug)
    ? FOLDER_WIINPAY_KEYS[slug]
    : '';
}

async function computeWebhookSigHex(secret, seed) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret || '')),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(`wp:${seed}`));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}

async function handleFolderWiinpayPix(body, slug, apiKey, awsBaseUrl, env) {
  const planoKey = String(body.plano || '').trim();
  const amount = Object.prototype.hasOwnProperty.call(PLAN_PRICES, planoKey)
    ? PLAN_PRICES[planoKey]
    : Number(body.amount || body.value || 0);

  if (!Number.isFinite(amount) || amount < 3) {
    return jsonResponse(400, { error: 'Valor inválido (mínimo R$ 3,00).' });
  }

  const extId = String(body.external_id || `sub_${Date.now()}`).trim();
  let webhookUrl = body.webhook_url;
  if (!webhookUrl && awsBaseUrl) {
    const sig = await computeWebhookSigHex(env?.WEBHOOK_SECRET || apiKey, extId);
    webhookUrl = `${awsBaseUrl}/api/webhook?wp_sig=${sig}&ext=${encodeURIComponent(extId)}`;
  }

  const payload = {
    api_key: apiKey,
    value: Number(amount.toFixed(2)),
    name: String(body.name || 'Assinante Privacy').slice(0, 100),
    email: String(body.email || 'assinante@souprivacy.com').slice(0, 120),
    description: String(body.description || 'Assinatura Exclusiva').slice(0, 200),
    ...(webhookUrl ? { webhook_url: webhookUrl } : {}),
    metadata: {
      external_id: extId,
      plano: planoKey,
      slug
    }
  };

  const fetchOpts = {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    fetchOpts.signal = AbortSignal.timeout(8000);
  }

  const wpRes = await fetch(WIINPAY_API_URL, fetchOpts);

  const wpData = await wpRes.json().catch(() => ({}));
  if (!wpRes.ok || !wpData?.data?.qr_code) {
    const msg = wpData?.error?.message || wpData?.message || 'Erro ao gerar PIX na WiinPay.';
    return jsonResponse(wpRes.status || 502, { error: msg, details: wpData });
  }

  const paymentId = String(wpData.data.paymentId || extId || `wp_${Date.now()}`);
  return jsonResponse(200, {
    transaction_id: paymentId,
    paymentId,
    pix_copia_cola: wpData.data.qr_code,
    qr_code: wpData.data.qr_code,
    status: 'pending',
    message: wpData.data.message || 'Pagamento gerado com sucesso.'
  });
}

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

  // Intercepta POST /api/pix quando a pasta possui uma API própria configurada
  if (url.pathname === '/api/pix' && request.method === 'POST') {
    const rawBody = await request.text();
    let parsedBody = {};
    try {
      parsedBody = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      parsedBody = {};
    }

    const folderSlug = resolveFolderSlug(parsedBody, request);
    const folderApiKey = getFolderWiinpayKey(folderSlug, env);
    if (folderApiKey) {
      try {
        return await handleFolderWiinpayPix(parsedBody, folderSlug, folderApiKey, base, env);
      } catch {
        return jsonResponse(502, { error: 'Erro interno ao comunicar com o gateway PIX.' });
      }
    }

    // Demais pastas/sites sem chave exclusiva seguem o fluxo normal para a AWS
    const headers = new Headers();
    const contentType = request.headers.get('content-type');
    if (contentType) headers.set('Content-Type', contentType);
    const auth = request.headers.get('authorization');
    if (auth) headers.set('Authorization', auth);
    const accept = request.headers.get('accept');
    if (accept) headers.set('Accept', accept);

    try {
      const upstream = await fetch(`${base}${url.pathname}${url.search}`, {
        method: 'POST',
        headers,
        body: rawBody
      });
      const resHeaders = new Headers(upstream.headers);
      resHeaders.set('Access-Control-Allow-Origin', '*');
      return new Response(upstream.body, {
        status: upstream.status,
        headers: resHeaders
      });
    } catch {
      return jsonResponse(502, { error: 'Falha ao comunicar com AWS API.' });
    }
  }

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
    return jsonResponse(502, { error: 'Falha ao comunicar com AWS API.' });
  }
}
