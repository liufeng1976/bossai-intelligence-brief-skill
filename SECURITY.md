# Security Policy

## Supported version

Security fixes are applied to the latest released version.

## Secrets

Use environment variables for all secrets:

- `BOSSAI_LLM_API_KEY`
- `BOSSAI_LLM_BASE_URL`
- `BOSSAI_LLM_MODEL`
- `BOSSAI_BRIEF_WEBHOOK_URL`

Never commit `.env`, private feed URLs, webhook URLs, API keys, downloaded private exports, or generated reports that contain sensitive information.

## Network scope

The default configuration reads public HTTP(S) sources only. Users are responsible for checking source terms, robots policies, rate limits, and regional requirements. Do not use this project to bypass authentication, paywalls, access controls, or anti-bot systems.

## Webhook behavior

Webhook delivery is disabled by default. It sends a compact JSON summary only after the user enables notification, configures the named environment variable, and runs with `--push`.

## Model behavior

AI review is disabled by default. When enabled, selected titles and summaries are sent to the configured OpenAI-compatible endpoint. Do not enable AI review for private or regulated content unless the endpoint and data handling are authorized.

## Reporting vulnerabilities

Do not disclose credentials or exploit details in a public issue. Contact the repository owner through a private published BossAI channel and include reproduction steps, impact, affected version, and suggested mitigation.
