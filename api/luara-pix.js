import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const OMEGAPAY_URL = 'https://app.omegapayments.com.br/api/v1';
const PLANS = {
  mensal: { amount: 25, name: 'Plano Mensal' },
  trimestral: { amount: 45, name: 'VIP + Chamada de Vídeo' },
  semestral: { amount: 80, name: 'Meu WhatsApp Pessoal' },
  vip: { amount: 59.90, name: 'Super Combo VIP' },
  vipblack: { amount: 39.90, name: 'Super Combo VIP (Black)' },
  extra12: { amount: 12, name: 'Liberação de Acesso' },
};
const IDENTIFIER = /^luara_[a-f0-9-]{36}$/;
const CLOSED_STATUSES = new Set(['CANCELED', 'EXPIRED', 'FAILED', 'REFUNDED', 'CHARGED_BACK']);

function sign(identifier, secret) {
  return createHmac('sha256', secret).update('luara-pix:' + identifier).digest('base64url');
}

function getVerifiedIdentifier(token, secret) {
  if (typeof token !== 'string') return null;
  const [identifier, signature, extra] = token.split('.');
  if (extra !== undefined) return null;
  if (!IDENTIFIER.test(identifier) || !/^[\w-]{43}$/.test(signature)) return null;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(sign(identifier, secret)))
    ? identifier
    : null;
}

function readBuyer(value) {
  if (typeof value?.name !== 'string' || typeof value?.email !== 'string' ||
      typeof value?.phone !== 'string') return null;
  const name = value.name.trim();
  const email = value.email.trim();
  const phone = value.phone.replace(/\D/g, '');
  if (name.length < 3 || name.length > 100 || email.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{10,13}$/.test(phone)) return null;
  return { name, email, phone };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const publicKey = process.env.OMEGAPAY_LUARA_CLIENT_ID;
  const secret = process.env.OMEGAPAY_LUARA_CLIENT_SECRET;
  if (!publicKey || !secret) {
    return res.status(503).json({ error: 'Pagamento Pix indisponível no momento.' });
  }

  const headers = {
    Accept: 'application/json',
    'x-public-key': publicKey,
    'x-secret-key': secret,
  };

  try {
    if (req.method === 'GET') {
      const identifier = getVerifiedIdentifier(req.query?.token, secret);
      if (!identifier) return res.status(400).json({ error: 'Pagamento inválido.' });

      const query = new URLSearchParams({ clientIdentifier: identifier });
      const response = await fetch(OMEGAPAY_URL + '/gateway/transactions?' + query, {
        headers,
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return res.status(502).json({ error: 'Não foi possível consultar o Pix.' });

      const result = await response.json();
      const transaction = result.data ?? result;
      const status = transaction.status;
      if (transaction.clientIdentifier !== identifier || typeof status !== 'string') {
        return res.status(502).json({ error: 'Não foi possível confirmar o Pix.' });
      }
      if (status === 'COMPLETED') return res.status(200).json({ status: 'paid' });
      return res.status(200).json({ status: CLOSED_STATUSES.has(status) ? 'closed' : 'pending' });
    }

    let body;
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    } catch {
      return res.status(400).json({ error: 'Dados de pagamento inválidos.' });
    }
    const planKey = body?.plano;
    const plan = typeof planKey === 'string' && Object.hasOwn(PLANS, planKey) && PLANS[planKey];
    if (!plan) return res.status(400).json({ error: 'Plano inválido.' });

    const client = readBuyer(body.client);
    if (!client) return res.status(400).json({ error: 'Informe nome, e-mail e telefone com DDD válidos.' });

    const identifier = 'luara_' + randomUUID();
    const response = await fetch(OMEGAPAY_URL + '/gateway/pix/receive', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier,
        amount: plan.amount,
        client,
        products: [{ name: 'Luara Antunes - ' + plan.name, externalId: planKey, price: plan.amount }],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return res.status(502).json({ error: 'Não foi possível gerar o Pix agora.' });

    const result = await response.json();
    const charge = result.data ?? result;
    const code = charge.pix?.qrCode ?? charge.pixInformation?.qrCode ?? charge.pix?.qr_code;
    if (typeof code !== 'string' || !code.trim() || charge.status === 'FAILED') {
      return res.status(502).json({ error: 'A OmegaPay não devolveu um código Pix.' });
    }

    return res.status(200).json({
      pix_copia_cola: code,
      checkout_token: identifier + '.' + sign(identifier, secret),
    });
  } catch {
    return res.status(502).json({ error: 'Falha ao comunicar com a OmegaPay. Tente novamente.' });
  }
}
