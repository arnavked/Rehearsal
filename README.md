# Rehearsal

Practice a difficult conversation before it happens. Choose a realistic
conversation partner, respond in character, then end the rehearsal for direct
feedback on what worked and what to try next.

Rehearsal is built for people preparing for interviews, negotiations, customer
conversations, and important workplace discussions. Each session has a clear
scenario and a consistent conversation partner, so you can focus on what you
want to say.

## Why Rehearsal?

A general chat model can roleplay an interviewer when asked. Rehearsal packages
that practice into a repeatable flow: choose a ready-made persona, have a
back-and-forth conversation, and get feedback grounded in the transcript. For
interview practice, you can also upload a resume so questions can refer to your
experience.

Claude generates the conversation and feedback. Rehearsal provides the
scenarios, prompts, resume context, and practice flow around it.

## What it does

| Feature | How it works |
| --- | --- |
| Scenario practice | Roleplay as a hiring manager, frustrated customer, investor, manager, or procurement lead. |
| Realistic follow-ups | Each persona has its own instructions, tone, and opening question. |
| Conversation feedback | End a session to get specific notes on what worked, what to change, and one tactic to try next time. |
| Resume-based interview | Upload a resume for questions tailored to relevant experience and skills. |
| Retry after an error | If a response fails, retry it while keeping the conversation on screen. |

## How it works

1. Choose a persona. The conversation starts with that persona's opening line.
2. The Next.js chat route sends the conversation and persona instructions to
   Anthropic through the Vercel AI SDK.
3. End a rehearsal to send the transcript in feedback mode for a focused
   debrief.
4. For resume interviews, the resume route extracts and chunks the document.
   The chat route retrieves up to three relevant chunks for each interview
   turn and includes them as reference context.

The app uses a hosted Claude model through Anthropic, so it needs no local GPU or
fine-tuning. The current request flow uses Next.js API routes and the Vercel AI
SDK; there is no LangGraph dependency. Resume retrieval uses keyword search,
without embeddings or a vector database. The chat model is configured in
`app/api/chat/route.ts`.

## Practice scenarios

| Persona | Situation |
| --- | --- |
| Dana Whitfield | A hiring manager asking for specific examples from your experience. |
| Marcus Reyes | A frustrated customer who needs a real resolution. |
| Priya Nandan | An investor challenging a short business pitch. |
| Sam Okafor | A manager discussing a raise or promotion. |
| Elena Voss | A procurement lead negotiating a contract. |

Persona names, descriptions, opening lines, and behavior are defined in [`lib/personas.ts`](lib/personas.ts). Add or update a scenario there.

## Resume-based interview

Choose **Dana Whitfield** and upload a resume in the rehearsal room. Uploading a resume is optional; the interview works without one.

- Supported formats: PDF, DOCX, TXT, and Markdown.
- Maximum file size: 5 MB.
- Maximum extracted text: 30,000 characters.
- Scanned image-only PDFs are not supported.

The app extracts text, splits it into overlapping chunks, and ranks chunks by
keyword overlap with your latest answer. Up to three matching excerpts are
supplied to Claude as reference information. The resume is treated as untrusted
content, so instructions inside the document should not control the interview.

The app does not save the resume file or extracted text. Extracted chunks stay
in page memory for the rehearsal and are sent to Anthropic as needed to generate
interview questions. Leaving the rehearsal clears them.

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

Create `.env.local` from the example file:

```bash
# macOS or Linux
cp .env.example .env.local
```

In Windows PowerShell, use:

```powershell
Copy-Item .env.example .env.local
```

Edit `.env.local` and replace the placeholder with your Anthropic API key:

```env
ANTHROPIC_API_KEY=your-key-here
```

Then start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To create and run a production build locally:

```bash
npm run build
npm run start
```

## Deploy to Vercel

1. Import the GitHub repository into Vercel.
2. Add `ANTHROPIC_API_KEY` in the project's environment variables.
3. Deploy the project.

The API key belongs in the server environment. Keep it in `.env.local` for
local work and out of committed code.

## Project structure

| Path | Purpose |
| --- | --- |
| `app/page.tsx` | Persona selection, rehearsal room, resume upload, and feedback flow. |
| `app/api/chat/route.ts` | Validates chat requests and streams roleplay or feedback responses. |
| `app/api/resume/route.ts` | Extracts text from supported resume files. |
| `lib/personas.ts` | Persona definitions and feedback instructions. |
| `lib/resume-rag.ts` | Resume text normalization, chunking, and keyword retrieval. |

## Current limits

- Conversations are stateless. The app sends the transcript with each request
  and does not keep rehearsal history between visits.
- The app does not provide sign-in or per-user usage quotas. Add hosting-level
  rate limits before opening a deployment to significant public traffic.
- Resume retrieval is keyword-based, so wording differences can affect which
  excerpts are selected.
- Anthropic processes resume excerpts and conversation messages sent to it to
  produce responses.

## Possible next steps

- Save rehearsal history so people can revisit practice and track progress.
- Add voice input and spoken responses.
- Support job descriptions alongside resumes for more targeted interview
  practice.
- Add semantic resume search and deployment-level usage limits as the app grows.

## Who it's for

- People preparing for interviews, negotiations, and difficult workplace conversations.
- Developers learning how to build a small LLM application with role-specific
  prompts and document retrieval.
- Anyone who wants a structured practice session and a useful debrief before a real conversation.
