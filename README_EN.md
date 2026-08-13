# BossAI Intelligence Brief Skill

[![CI](https://github.com/liufeng1976/bossai-intelligence-brief-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/liufeng1976/bossai-intelligence-brief-skill/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/liufeng1976/bossai-intelligence-brief-skill)](https://github.com/liufeng1976/bossai-intelligence-brief-skill/releases)
[![License](https://img.shields.io/badge/license-non--commercial-orange)](LICENSE.md)

An installable Skill for OpenClaw, Hermes, Claude Code, Codex, and other agent hosts. It collects configured public sources, normalizes and deduplicates items, triages them into **MUST_READ / QUICK_READ / SKIP**, and generates a daily Markdown and JSON brief.

## What it does

```text
24 example public sources
→ collect and normalize
→ filter by lookback window
→ deduplicate
→ topic, freshness, source, and engagement scoring
→ optional OpenAI-compatible review
→ Markdown + JSON brief
→ optional user-configured webhook
```

Supported sources:

- Hacker News official API;
- ArXiv RSS categories;
- Reddit subreddit RSS;
- general RSS and Atom feeds;
- user-owned fallback feed URLs.

## Quick start

Node.js 20.11 or newer is required. There are no runtime dependencies.

```bash
npm test
npm run demo
```

Demo outputs:

```text
outputs/demo/brief.md
outputs/demo/brief.json
outputs/demo/manifest.json
```

Live run:

```bash
node bin/bossai-intelligence-brief.mjs run \
  --config config/sources.example.json \
  --output outputs/latest
```

## Agent installation

After the repository is published:

```bash
npx -y github:liufeng1976/bossai-intelligence-brief-skill --agent codex
```

Replace `codex` with `openclaw`, `hermes`, or `claude` when appropriate. See `AGENT_INSTALL.md`.

## Optional AI review

Set `llm.enabled=true` and configure:

```text
BOSSAI_LLM_API_KEY
BOSSAI_LLM_BASE_URL
BOSSAI_LLM_MODEL
```

The deterministic classifier remains available without an API key. The result explicitly states whether AI review was actually used.

## Scheduling and delivery

Use the host agent scheduler, Windows Task Scheduler, cron, or CI to call the same command at 07:00. Webhook delivery is disabled by default and requires a user-configured `BOSSAI_BRIEF_WEBHOOK_URL`. See `docs/SCHEDULING.md`.

## Truthfulness and safety

- Failed sources remain visible in the manifest and report.
- `manifest.ok=true` means the output files were generated; `manifest.status` is `complete`, `partial`, or `failed` according to source health.
- Empty feeds are separated from failed feeds.
- Public posts are evidence, not verified demand or revenue.
- The Skill does not log in, publish, message customers, pay, refund, or delete external data.
- `NODE_TLS_REJECT_UNAUTHORIZED=0` is reported as a security warning.

## License

Source is available for learning, evaluation, modification, and personal non-commercial use. Commercial SaaS, paid delivery, enterprise profit-making use, white-label distribution, paid integration, or managed service requires written authorization from **刘风 / BossAI**.

See `LICENSE.md` and `COMMERCIAL_LICENSE.md`.
