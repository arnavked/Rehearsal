# Deploying Rehearsal

The app is a standard Next.js 15 project and runs on any Node host. You need one
secret to make it work — and it can be **free**.

## Get a free API key (pick one)

| Provider | Where | Free allowance | Notes |
| --- | --- | --- | --- |
| **Groq** (recommended) | <https://console.groq.com/keys> | ~1,000 requests/day now, 100/day from 2026-12-14 | No card. Fastest. Not used for training. Model: `openai/gpt-oss-120b` |
| **Google Gemini** | <https://aistudio.google.com/apikey> | 500 requests/day on Flash-Lite | No card. Free-tier prompts may be used to improve Google products. Model: `gemini-3.5-flash-lite` |
| OpenAI (paid) | <https://platform.openai.com/api-keys> | None | Only if you want a paid model. Model: `gpt-6.1-terra` |

For a portfolio demo, **Groq** is the best default: no card, no billing, and 100
requests/day is plenty. The app asks for the key through the `GROQ_API_KEY`
environment variable.

> Use `gemini-3.8-flash` only if you accept 20 requests/day. Use Flash-Lite for
> 500/day.

---

## Option A — Vercel (fastest, recommended)

1. Go to <https://vercel.com/new> and sign in with GitHub.
2. Select the `arnavked/Rehearsal` repository → **Import**.
3. Vercel auto-detects Next.js. Leave the build settings alone.
4. Open **Environment Variables** and add:

   | Name | Value |
   | --- | --- |
   | `GROQ_API_KEY` | your Groq key |

   Optional (recommended for a public URL):

   | Name | Value |
   | --- | --- |
   | `UPSTASH_REDIS_REST_URL` | from <https://console.upstash.com> |
   | `UPSTASH_REDIS_REST_TOKEN` | from <https://console.upstash.com> |
   | `AI_MODEL` | `openai/gpt-oss-120b` (the default) |

5. Click **Deploy**. It takes about a minute.
6. Copy the deployment URL (e.g. `https://rehearsal-xyz.vercel.app`).
7. Go to **Settings → Environment Variables**, set `NEXT_PUBLIC_SITE_URL` to that
   URL, then **Redeploy** (Deployments → ⋯ → Redeploy) so link previews use it.
8. On GitHub, open the repo → **About** (gear icon) → paste the URL into
   **Website** and save.

### Verify it works

- Open the URL. You should see the persona grid.
- Pick **Dana Whitfield**, type a reply, and send. If you get a reply, the key and
  the streaming path are working.
- If the page loads but replies fail, open Vercel → **Deployments → Functions**
  (or **Logs**) and look for `401`, `429`, or `insufficient_quota`.
  - `401` → wrong/missing key.
  - `429` → free-tier rate limit (Groq: 30/min, 100/day).
  - `503 Chat service is not configured` → the env var is missing or was added
    after the build; redeploy.

---

## Option B — Render

A `render.yaml` blueprint is included, so this is mostly clicks.

1. Go to <https://dashboard.render.com/blueprints> → **New Blueprint Instance**.
2. Connect the `arnavked/Rehearsal` repository. Render reads `render.yaml`.
3. When prompted, paste `GROQ_API_KEY`. Leave the other values empty unless you
   have them.
4. **Apply**. The first build takes a few minutes.
5. Copy the service URL (e.g. `https://rehearsal-abc.onrender.com`).
6. In the Render dashboard → **Environment**, set `NEXT_PUBLIC_SITE_URL` to that
   URL, then **Manual Deploy → Clear build cache & deploy**.
7. Set the GitHub repo **Website** to the Render URL.

> Render's free plan sleeps after inactivity, so the first request after a pause
> is slow (10–30s). That is normal, not a bug.

> The chat route uses the **Node** runtime (`export const runtime = "nodejs"`),
> not Edge, because self-hosted Next.js cannot run Edge API routes. This is why
> the same code works on both Vercel and Render.

---

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | one of these | Groq key. Default provider. |
| `GEMINI_API_KEY` | one of these | Google AI Studio key. |
| `OPENAI_API_KEY` | one of these | Paid OpenAI key. |
| `AI_PROVIDER` | no | Force `groq`, `gemini`, or `openai` when several keys exist. |
| `AI_MODEL` | no | Override the model id. Defaults per provider (see below). |
| `AI_BASE_URL` | no | Use any other OpenAI-compatible endpoint. Requires `AI_API_KEY` and `AI_MODEL`. |
| `AI_API_KEY` | no | Key for `AI_BASE_URL`. |
| `NEXT_PUBLIC_SITE_URL` | no | Canonical URL for Open Graph/Twitter metadata. |
| `UPSTASH_REDIS_REST_URL` | no | Shared rate limiting across instances. |
| `UPSTASH_REDIS_REST_TOKEN` | no | Upstash token. |

Default models:

| `AI_PROVIDER` | Default `AI_MODEL` |
| --- | --- |
| `groq` | `openai/gpt-oss-120b` |
| `gemini` | `gemini-3.5-flash-lite` |
| `openai` | `gpt-6.1-terra` |

> Avoid `gpt-5`, `gpt-5-mini`, and `gpt-5-nano` — OpenAI shuts them down on
> 2026-12-11. Avoid Llama model ids on Groq; they left the free tier in 2026.

---

## Smoke test after deploying

```bash
# Should be 400: validation works and never reaches the provider.
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$URL/api/chat" \
  -H 'content-type: application/json' \
  -d '{"messages":[{"id":"u","role":"user","parts":[{"type":"text","text":"hi"}]}],"personaId":"nope","mode":"roleplay"}'

# Should be 200 and start streaming text.
curl -N -X POST "$URL/api/chat" \
  -H 'content-type: application/json' \
  -d '{"messages":[{"id":"u","role":"user","parts":[{"type":"text","text":"Hello, I am ready to start."}]}],"personaId":"hiring-manager","mode":"roleplay"}'
```

If the second command returns `Chat service is not configured`, no provider key
was found at runtime.
