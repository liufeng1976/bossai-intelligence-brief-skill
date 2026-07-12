# BossAI Intelligence Brief Skill — Agent Rules

This repository contains one focused Skill: collect configured public sources, normalize and deduplicate items, classify them into MUST_READ / QUICK_READ / SKIP, and produce a daily intelligence brief.

When asked to install, configure, run, or test this Skill, the Agent must perform the work instead of only describing commands.

## Required workflow

1. Read `skill/SKILL.md`, `README.md`, `SECURITY.md`, `LICENSE.md`, and `COMMERCIAL_LICENSE.md`.
2. Validate the source configuration before running a live scan.
3. Prefer fixture/demo mode for initial verification.
4. Run `npm test` before claiming the Skill works.
5. Never claim a source was collected unless the run result contains that source and item.
6. Keep failed sources visible in the report; do not silently hide collection failures.

## Safety boundaries

- Read public sources only.
- Do not log API keys, webhook secrets, private feed URLs, or full environment files.
- Do not publish content, send customer messages, log in to platforms, or modify source accounts.
- Webhook delivery is optional and must only use a URL explicitly configured by the user.
- Treat summaries and opportunity suggestions as analysis, not verified facts or guaranteed business opportunities.

## Licensing

Source is available for viewing, learning, modification, and personal non-commercial use. Commercial use, paid services, SaaS integration, enterprise internal use for profit, redistribution in a paid product, or white-label delivery requires written authorization from 刘风 / BossAI.
