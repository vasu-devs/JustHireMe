# Sponsored writing with Neon AI Gateway

The website works without a gateway. `GET /api/assist` reports whether the server has opted in and has the required settings. It never calls Neon. A valid configuration alone cannot prove the token, database permissions, credit balance or regional model access.

## Enable for one deployment

1. Apply [server/store.sql](server/store.sql) to the website database if needed, then apply [server/assist.sql](server/assist.sql). Reapplying the latter preserves counters. Keep the existing server-only `DATABASE_URL`.
2. Follow [Neon’s setup guide](https://neon.com/docs/ai-gateway/get-started) for a supported branch with credits. Create a separate credential with only the `ai_gateway:invoke` scope. On the Free plan, use **Settings → Credentials**. Put that credential in `NEON_AI_GATEWAY_TOKEN`. Use the same branch’s HTTPS host as `NEON_AI_GATEWAY_BASE_URL`, with no path or query. The server appends `/v1/chat/completions`.
3. Set `ASSIST_HASH_SALT` to a dedicated random secret of at least 32 characters. Use the same value across instances. Keep all settings server-side, out of source control and out of any `VITE_` variables.
4. Set the optional request limits below, then set `ASSIST_ENABLED=true` only on the intended deployment. Unset it to disable sponsored requests. Apply settings through the existing release process. Keep automatic credit purchases off if the grant is the budget.

| Setting | Default | Allowed |
| --- | ---: | ---: |
| `ASSIST_DAILY_PER_CLIENT` | 10 | 1–50 |
| `ASSIST_DAILY_TOTAL` | 250 | 1–1,000 |

Both reset at midnight UTC. These settings cap request counts. Check actual spending in Neon. The fixed model is `gpt-oss-120b`. The [chat endpoint](https://neon.com/docs/ai-gateway/chat-completions) receives only the selected writing task’s instructions and the reviewed text. Short edits and explanations allow 2,400 UTF-8 bytes of source. Other tasks allow 12,000. Each call has a task-specific cap of 512–2,400 output tokens including reasoning and a 25-second timeout. There is no automatic retry.

## Privacy and quotas

The route accepts only same-origin JSON posts with `kind` and `source`. The user should remove identifying details before sending. The server blocks common credential and email patterns. It cannot recognize every identifier. JustHireMe’s handler does not log or save text or replies. [Neon’s retention policy](https://neon.com/docs/ai-gateway/data-retention) explains provider handling, including possible safety retention by Databricks for up to 30 days.

Postgres records a site counter and a daily keyed hash of the client IP with its counter. Previous days are deleted on the next valid reservation. Vercel supplies the [edge IP header](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for). Other hosts use the direct socket address, so a reverse proxy can share one allowance across visitors. The quota limits spending. It does not authenticate users. A database failure stops generation. Each attempt reserves both slots before contacting the gateway, even if the answer later times out or fails.

## Verify without spending credits

In `website/`, run `node tests/assist.mjs` and `node tests/assist-db.mjs`. The first uses fake provider responses. The second needs the PostgreSQL command-line tools and checks quota contention against a disposable local database. Neither uses production credentials or submits an application.
