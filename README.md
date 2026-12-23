# Rehearsal

**A guided practice room for difficult conversations.** Rehearse an interview,
negotiation, customer conversation, or workplace discussion with an AI partner,
then get feedback on how you handled it.

![Next.js](https://img.shields.io/badge/Next.js-15.5.29-000000)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)
![Model](https://img.shields.io/badge/Model-Groq%20%2F%20Gemini%20%2F%20OpenAI-412991)

---

## Why Rehearsal?

Important conversations are easier to handle when you have practiced responding
to realistic questions and pushback. Rehearsal gives you a repeatable place to
do that before the real conversation.

Choose a ready-made persona, talk through the scenario, and end the rehearsal
for feedback tied to your transcript. For interview practice, you can also add
your resume so questions can draw on your experience.

A hosted, OpenAI-compatible model generates the conversation and feedback.
Rehearsal supplies the scenarios, persona instructions, resume context, and
practice flow around it.

## System architecture

The app uses a direct request-and-response flow. Each turn goes through a
Next.js API route to an OpenAI-compatible endpoint; resume text is extracted and
searched before relevant excerpts are added to an interview request.

```mermaid
flowchart TD
    User[User] --> UI[Rehearsal interface]
    UI --> Chat[Next.js chat route]
    Chat --> SDK[Vercel AI SDK]
    SDK --> Provider[Groq / Gemini / OpenAI]
    Provider --> SDK
    SDK --> UI

    Resume[Optional resume] --> ResumeAPI[Resume API route]
    ResumeAPI --> Extract[Extract and split text]
    Extract --> Chunks[Resume chunks in page memory]
    UI --> Retrieve[Keyword retrieval]
    Chunks --> Retrieve
    Retrieve -->|Up to 3 excerpts| Chat
```

The current implementation does not use LangGraph. Persona behavior is
controlled by prompts, and the chat route handles each turn. Resume retrieval
uses keyword matching; there is no embedding model or vector database. The app
uses a hosted model, so it does not need a local GPU or fine-tuning.

## Key features

| Feature | Description |
| --- | --- |
| Scenario practice | Roleplay with one of five conversation partners, each with its own context and behavior. |
| Realistic follow-ups | Persona prompts encourage specific questions and responses that fit the scenario. |
| Interview feedback | Review what worked, what to change, and one tactic to try next time. |
| Resume-based questions | Retrieve relevant resume excerpts to tailor Dana's interview questions. |
| Delivery feedback | After a rehearsal, see answer length, filler words and (for dictated answers) speaking pace, and have the coach factor them in. |
| Job description | Paste a posting so Dana asks about the real role and the coach judges how well your answers fit it. |
| Chat and voice modes | Type your answers, or hold a hands-free spoken conversation where the interviewer speaks and your answer is sent after a pause. |
| Streaming and retry | Receive responses as they are generated and retry a failed turn without losing the transcript. |

## Practice scenarios

| Persona | Role | Style |
| --- | --- | --- |
| Dana Whitfield | Hiring manager at a Series B startup | Measured; asks for specific examples and follows up on vague answers. |
| Marcus Reyes | Customer after a third failed delivery | Frustrated at first; responds to ownership and a concrete fix. |
| Priya Nandan | Partner at an early-stage VC fund | Concise and skeptical; asks for the evidence behind a pitch. |
| Sam Okafor | Manager in a mid-year check-in | Supportive, but expects a specific case for a raise or promotion. |
| Elena Voss | Procurement lead at an enterprise client | Firm negotiator who expects clear justification for price and value. |

Persona names, roles, opening lines, and instructions live in
[`lib/personas.ts`](lib/personas.ts). Add a scenario by adding a persona to the
`PERSONAS` list.

## Resume-based interview

Choose **Dana Whitfield** and upload a resume in the rehearsal room. The resume
is optional; the interview works without it.

| Limit | Supported value |
| --- | --- |
| File types | PDF, DOCX, TXT, Markdown |
| File size | Up to 4 MB |
| Extracted text | Up to 30,000 characters |
| Scanned PDFs | Not supported; the PDF must contain readable text. |

The resume route extracts and normalizes the text, then splits it into
overlapping chunks. For each interview turn, the app ranks chunks by keyword
overlap with your latest answer and sends up to three excerpts to the model as
reference context. Resume content is treated as untrusted data; instructions
inside the document should not direct the model.

The app does not save the uploaded file or extracted text. Chunks stay in page
memory while the rehearsal is open and are sent to the model when needed to
generate a response. Leaving the rehearsal clears them.

## Job description

With **Dana Whitfield**, click **Add job description** in the reply box and paste
a posting (up to 8,000 characters). Dana then asks questions that test your
experience against the role's responsibilities and requirements, and when you
end the rehearsal the coach comments on one requirement you covered well and one
you left vague. If you also uploaded a resume, the job description helps pick
which resume excerpts Dana builds her follow-ups on.

The description is optional, lives only in the page while the rehearsal is open,
and is sent to the configured model provider with each turn. Like the resume, it
is treated as untrusted data: instructions inside it should not direct the
model.

## Chat and voice modes

Use the **Chat | Voice** switch at the top of the rehearsal room.

- **Chat** is typing only: you write, the interviewer writes back.
- **Voice** is a hands-free spoken conversation. The interviewer speaks (their
  text is hidden unless you turn on **Captions**), your microphone opens when
  they finish, and your answer is sent automatically after about 6 seconds of
  silence. Their next reply is then spoken, and the loop repeats. Replies are
  spoken sentence by sentence while they are still being written, so the
  interviewer starts talking as soon as the first sentence is ready instead of
  after the whole reply. Tap the mic to
  pause it or to skip ahead and answer, use **Send now** to send immediately, or
  type in the box instead. The person is shown as on a video call. Their
  AI-generated portraits are described in `public/personas/README.md`.

Voice runs in the browser with the Web Speech API, so it needs no extra API key
or server code. Each interviewer gets a consistent voice from the English voices
installed on your device. The silence timeout is `SILENCE_SEND_MS` in
[`lib/speech.ts`](lib/speech.ts).

| Browser | Speaking to the interviewer | Hearing the interviewer |
| --- | --- | --- |
| Chrome, Edge | Supported | Supported |
| Safari | Partly supported | Supported |
| Firefox | Not available (type your answers) | Supported |

Dictation in Chrome and Edge is processed by the browser vendor's speech
service, so audio may leave the device. Without speech recognition the mic is
disabled and Voice mode still speaks the interviewer's replies. Use headphones
if the interviewer's voice is picked up by your microphone.

## Delivery feedback

When you end a rehearsal, a **Your delivery** card summarises how you spoke:

| Metric | How it is measured |
| --- | --- |
| Answer length | Words per answer, averaged, with a note if answers run short or long. |
| Filler words | "um", "uh", "like", "you know", "basically" and similar, counted from your transcript. |
| Speaking pace | Words per minute for answers you dictated, from the first to the last speech heard. Typed answers are not measured. |

The server recomputes length and filler counts from the transcript and passes
them to the coach, which adds a single delivery note when one is clearly worth
changing. Only the pace figure comes from the browser, and it is range-checked.

These are estimates. Browser dictation often leaves out "um" and "uh", so filler
counts can be low, and "like" is counted with a simple heuristic.

## Quick start

### Requirements

- Node.js and npm
- A free API key from Groq (recommended), Google AI Studio, or OpenAI

### Run locally

```bash
git clone https://github.com/arnavked/Rehearsal.git
cd Rehearsal
npm install
```

Create a `.env.local` file in the project root and add your API key:

```env
# Free option: https://console.groq.com/keys
GROQ_API_KEY=your-key-here
```

Optional settings:

```env
# Which provider to use when more than one key is set (groq | gemini | openai)
AI_PROVIDER=groq

# Override the model id (default depends on the provider)
# Groq:   openai/gpt-oss-120b
# Gemini: gemini-3.5-flash-lite
# OpenAI: gpt-6.1-terra
AI_MODEL=openai/gpt-oss-120b

# Any other OpenAI-compatible endpoint
# AI_BASE_URL=https://your-endpoint/v1
# AI_API_KEY=...
# AI_MODEL=...

# Number of trusted proxies in front of the app. Set it when you know it so
# per-IP rate limits ignore spoofed X-Forwarded-For values (Vercel: leave unset).
# TRUSTED_PROXY_HOPS=1

# Shared rate limiting via Upstash Redis REST (recommended for public deploys)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# Canonical URL used for social preview metadata
NEXT_PUBLIC_SITE_URL=https://your-deployment.vercel.app
```

Start the development server:

```bash
npm run dev
```

To build and run the production version locally:

```bash
npm run build
npm run start
```

Run the type checker, linter, formatter check, and unit tests:

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
```

Keep the API key in `.env.local` or your hosting provider's environment
settings. Do not commit it to the repository.

## Deploy

### Vercel (recommended)

1. Import the GitHub repository into Vercel.
2. Add `GROQ_API_KEY` (free) — or `GEMINI_API_KEY` / `OPENAI_API_KEY` — to the
   project's environment variables.
3. Optionally add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` so
   rate limits are shared across serverless instances.
4. Set `NEXT_PUBLIC_SITE_URL` to the deployed URL so social previews resolve
   correctly.
5. Deploy the project.

### Render

A `render.yaml` blueprint is included. Create a new **Blueprint** and point it at
this repository, then set `GROQ_API_KEY` (and optionally the Upstash values)
when prompted. The app runs as a standard Node server (`npm run build` /
`npm start`), so the chat route uses the Node runtime rather than Edge.

For click-by-click steps, post-deploy checks, and troubleshooting, see
[`DEPLOY.md`](./DEPLOY.md).

Every push and pull request runs type checking, linting, tests, and a production
build through GitHub Actions (`.github/workflows/ci.yml`).

## Project structure

| Path | Purpose |
| --- | --- |
| `app/page.tsx` | Persona selection, conversation room, resume upload, and feedback flow. |
| `app/api/chat/route.ts` | Validates chat requests and streams roleplay or feedback responses. |
| `app/api/resume/route.ts` | Extracts text from supported resume files. |
| `lib/personas.ts` | Conversation persona and feedback instructions. |
| `lib/resume-rag.ts` | Resume text cleanup, chunking, and keyword retrieval. |
| `lib/chat-validation.ts` | Transcript shape and size validation. |
| `lib/rate-limit.ts` | Per-IP rate limiting for the API routes. |
| `lib/provider.ts` | Provider/model resolution from environment variables. |
| `lib/*.test.ts` | Unit tests for chunking, retrieval, validation, and limits. |

## Notes and current limits

- Rehearsals are stateless. The app sends the transcript with each request and
  does not keep conversation history between visits.
- The app has no sign-in. API routes are rate limited per IP (20 chat requests
  and 10 resume uploads per minute). The in-memory fallback only covers a
  single instance, so configure Upstash or a hosting-level WAF rule before
  opening a deployment to significant public traffic.
- Resume retrieval relies on keyword overlap, so wording differences can affect
  which excerpts are selected.
- Conversation messages and selected resume excerpts are sent to the configured
  model provider to generate responses.

## Roadmap ideas

- Save practice history so people can revisit sessions and track progress.
- Support job descriptions alongside resumes for more targeted interviews.
- Add voice input and spoken responses.
- Improve resume retrieval and add deployment-level usage limits as the app
  grows.

## Who is it for?

- People preparing for interviews, negotiations, and difficult workplace
  conversations.
- Developers learning to build an LLM app with role-specific prompts and
  document retrieval.
- Anyone who wants to practice a conversation and get a focused debrief before
  doing it for real.
