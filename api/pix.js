// Vercel Serverless Function — Cria pagamento PIX via WiinPay API v2
// Mantém a API key no servidor e evita problemas de CORS no navegador.

const WIINPAY_API_URL = 'https://api-v2.wiinpay.com.br/payment/create';
const DEFAULT_API_KEY = 'fab9e3efaccd546d93aac2fca5de02af7fa10ea141310e504f0c63d676d2f4aa';
const PLAN_PRICES = {
  mensal: 25.00,
  trimestral: 45.00,
  semestral: 80.00,
  extra12: 12.00
};

// Cache em memória (best-effort na instância warm da Vercel)
global.__wiinpayPayments = global.__wiinpayPayments || new Map();

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const planoKey = String(body.plano || '').trim();
    const amount = Object.prototype.hasOwnProperty.call(PLAN_PRICES, planoKey)
      ? PLAN_PRICES[planoKey]
      : Number(body.amount || body.value || 0);

    if (!Number.isFinite(amount) || amount < 3) {
      return res.status(400).json({ error: 'Valor inválido (mínimo R$ 3,00).' });
    }

    const apiKey = process.env.WIINPAY_API_KEY || DEFAULT_API_KEY;
    const host = req.headers['x-forwarded-host'] || req.headers.host || '';
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const webhookUrl = body.webhook_url || (host ? `${proto}://${host}/api/webhook` : undefined);

    const payload = {
      api_key: apiKey,
      value: Number(amount.toFixed(2)),
      name: String(body.name || 'Assinante Privacy').slice(0, 100),
      email: String(body.email || 'assinante@exclusiivip.com').slice(0, 120),
      description: String(body.description || 'Assinatura Exclusiva').slice(0, 200),
      metadata: {
        external_id: body.external_id || `sub_${Date.now()}`,
        plano: body.plano || ''
      }
    };

    if (webhookUrl) {
      payload.webhook_url = webhookUrl;
    }

    const response = await fetch(WIINPAY_API_URL, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data?.data?.qr_code) {
      const msg = data?.error?.message || data?.message || 'Erro ao gerar PIX na WiinPay.';
      return res.status(response.status || 502).json({ error: msg, details: data });
    }

    const paymentId = data.data.paymentId || body.external_id || `wp_${Date.now()}`;
    const qrCode = data.data.qr_code;

    global.__wiinpayPayments.set(String(paymentId), {
      status: 'pending',
      amount: payload.value,
      createdAt: Date.now()
    });

    return res.status(200).json({
      transaction_id: paymentId,
      paymentId,
      pix_copia_cola: qrCode,
      qr_code: qrCode,
      status: 'pending',
      message: data.data.message || 'Pagamento gerado com sucesso.'
    });
  } catch (err) {
    return res.status(500).json({ error: 'Erro interno ao processar pagamento PIX.' });
  }
}
