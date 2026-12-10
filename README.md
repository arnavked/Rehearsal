# Rehearsal

**A guided practice room for difficult conversations.** Rehearse an interview,
negotiation, customer conversation, or workplace discussion with an AI partner,
then get feedback on how you handled it.

![Next.js](https://img.shields.io/badge/Next.js-15.5.29-000000)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)
![Model](https://img.shields.io/badge/Model-Anthropic-191919)

---

## Why Rehearsal?

Important conversations are easier to handle when you have practiced responding
to realistic questions and pushback. Rehearsal gives you a repeatable place to
do that before the real conversation.

Choose a ready-made persona, talk through the scenario, and end the rehearsal
for feedback tied to your transcript. For interview practice, you can also add
your resume so questions can draw on your experience.

Claude generates the conversation and feedback. Rehearsal supplies the
scenarios, persona instructions, resume context, and practice flow around it.

## System architecture

The app uses a direct request-and-response flow. Each turn goes through a
Next.js API route to Anthropic; resume text is extracted and searched before
relevant excerpts are added to an interview request.

```mermaid
flowchart TD
    User[User] --> UI[Rehearsal interface]
    UI --> Chat[Next.js chat route]
    Chat --> SDK[Vercel AI SDK]
    SDK --> Claude[Anthropic Claude]
    Claude --> SDK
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
uses a hosted Claude model, so it does not need a local GPU or fine-tuning.

## Key features

| Feature | Description |
| --- | --- |
| Scenario practice | Roleplay with one of five conversation partners, each with its own context and behavior. |
| Realistic follow-ups | Persona prompts encourage specific questions and responses that fit the scenario. |
| Interview feedback | Review what worked, what to change, and one tactic to try next time. |
| Resume-based questions | Retrieve relevant resume excerpts to tailor Dana's interview questions. |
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
| File size | Up to 5 MB |
| Extracted text | Up to 30,000 characters |
| Scanned PDFs | Not supported; the PDF must contain readable text. |

The resume route extracts and normalizes the text, then splits it into
overlapping chunks. For each interview turn, the app ranks chunks by keyword
overlap with your latest answer and sends up to three excerpts to Claude as
reference context. Resume content is treated as untrusted data; instructions
inside the document should not direct the model.

The app does not save the uploaded file or extracted text. Chunks stay in page
memory while the rehearsal is open and are sent to Anthropic when needed to
generate a response. Leaving the rehearsal clears them.

## Quick start

### Requirements

- Node.js and npm
- An Anthropic API key

### Run locally

```bash
git clone https://github.com/arnavked/Rehersal.git
cd Rehersal
npm install
```

Create a `.env.local` file in the project root and add your API key:

```env
ANTHROPIC_API_KEY=your-key-here
```

Optional settings:

```env
# Override the Claude model (default: claude-sonnet-5)
ANTHROPIC_MODEL=claude-sonnet-5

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

Open [http://localhost:3000](http://localhost:3000).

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

## Deploy to Vercel

1. Import the GitHub repository into Vercel.
2. Add `ANTHROPIC_API_KEY` to the project's environment variables.
3. Optionally add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` so
   rate limits are shared across serverless instances.
4. Set `NEXT_PUBLIC_SITE_URL` to the deployed URL so social previews resolve
   correctly.
5. Deploy the project.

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
| `lib/*.test.ts` | Unit tests for chunking, retrieval, validation, and limits. |

## Notes and current limits

- Rehearsals are stateless. The app sends the transcript with each request and
  does not keep conversation history between visits.
- The app has no sign-in. API routes are rate limited per IP (30 chat requests
  and 10 resume uploads per minute). The in-memory fallback only covers a
  single instance, so configure Upstash or a hosting-level WAF rule before
  opening a deployment to significant public traffic.
- Resume retrieval relies on keyword overlap, so wording differences can affect
  which excerpts are selected.
- Conversation messages and selected resume excerpts are sent to Anthropic to
  generate responses.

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
