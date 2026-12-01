// Retorna configuração pública (AWS Cognito/API Gateway) para o painel /admin e /site.html
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const apiBase = (process.env.AWS_API_URL || 'https://f0g7w91er3.execute-api.us-east-2.amazonaws.com').replace(/\/+$/, '');
  const cognitoClientId = process.env.COGNITO_CLIENT_ID || '2jn4nuupvi1tpjuabb5ca3s48u';
  const cognitoUserPoolId = process.env.COGNITO_USER_POOL_ID || 'us-east-2_7QuJmYZQA';
  const region = process.env.COGNITO_REGION || cognitoUserPoolId.split('_')[0] || 'us-east-2';

  return res.status(200).json({
    configured: true,
    provider: 'aws',
    apiBase,
    region,
    cognitoClientId,
    cognitoUserPoolId
  });
}
