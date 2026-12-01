// Retorna configuração pública (AWS Cognito/API Gateway ou Supabase) para o painel /admin e /site.html
import { getSupabaseEnv } from './_supabase.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const awsApiUrl = (process.env.AWS_API_URL || '').replace(/\/+$/, '');
  const cognitoClientId = process.env.COGNITO_CLIENT_ID || '';
  const cognitoUserPoolId = process.env.COGNITO_USER_POOL_ID || '';
  const region = process.env.AWS_REGION || 'us-east-1';

  if (awsApiUrl && cognitoClientId) {
    return res.status(200).json({
      configured: true,
      provider: 'aws',
      apiBase: awsApiUrl,
      region,
      cognitoClientId,
      cognitoUserPoolId
    });
  }

  const { url, anonKey, configured } = getSupabaseEnv();
  return res.status(200).json({
    configured,
    provider: 'supabase',
    supabaseUrl: url,
    supabaseAnonKey: anonKey
  });
}
