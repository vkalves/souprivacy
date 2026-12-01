# Deploy do Backend na AWS (Cognito + DynamoDB + S3 + Lambda)

O arquivo `aws/template.yaml` cria toda a infraestrutura na AWS automaticamente (dentro do Free Tier):
- **Amazon Cognito**: Cadastro e login com qualquer e-mail + envio de código de verificação por e-mail
- **DynamoDB**: Tabelas `SouPrivacyProfiles`, `SouPrivacyGateways`, `SouPrivacySites`, `SouPrivacyAnalytics`
- **Amazon S3**: Bucket público para upload de fotos de perfil, banners e mídias
- **AWS Lambda + API Gateway**: Todas as rotas `/api/*`

## Passo 1 — Subir a stack na AWS (AWS SAM CLI)

No terminal, com a AWS CLI configurada (`aws configure`):

```bash
cd aws
sam build
sam deploy --guided
```

Durante o `--guided`, informe:
- **Stack Name:** `souprivacy-backend`
- **AWS Region:** `us-east-1` (ou a de sua preferência)
- **Parameter SuperAdminEmail:** `valdickalves19@gmail.com`
- Confirme criação de roles IAM (`Y`)

Ao final, o comando exibirá nos **Outputs**:
- `ApiUrl` (ex: `https://abc123.execute-api.us-east-1.amazonaws.com`)
- `CognitoUserPoolId`
- `CognitoClientId`

## Passo 2 — Conectar na Vercel

No painel do projeto na **Vercel → Settings → Environment Variables**, adicione:
- `AWS_API_URL` = valor de `ApiUrl`
- `COGNITO_USER_POOL_ID` = valor de `CognitoUserPoolId`
- `COGNITO_CLIENT_ID` = valor de `CognitoClientId`
- `AWS_REGION` = região usada (ex: `us-east-1`)

Depois faça **Redeploy** na Vercel e acesse `https://www.souprivacy.com/admin/`.
