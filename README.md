# AI-First CRM — HCP Module (Log Interaction Screen)

This is my submission for the AI-First CRM assignment. The brief asks for a "Log Interaction" screen for medical sales reps, with two ways to enter data: a structured form, and a conversational AI assistant, kept in sync with each other. Below I've explained what I built, how the LangGraph agent is structured, and two places where I deviated slightly from the original spec (with reasons).

## What it does

A rep can either fill out the form on the left directly, or talk to the assistant on the right — by typing, by holding the mic button and speaking, or by uploading a photo of physical meeting notes. All three feed into the same LangGraph agent, which figures out what the user is trying to do and updates the shared form state accordingly. Both panels read from the same Redux store, so there's no separate "sync" logic required — editing one is editing the other.

## Two deviations from the spec, and why

**Database.** The brief asks for MySQL/Postgres. I used an in-memory Python store instead (`backend/app/memory_store.py`). Given the timeframe, I chose to put the effort into the LangGraph logic itself rather than database setup and migrations. The store is written with the same function signatures a real DB layer would use (`save_interaction`, `get_interaction`), so swapping in SQLAlchemy and an actual database later is a contained change rather than a rewrite. Data does not persist across backend restarts in this version.

**Model.** The brief specifies `gemma2-9b-it`. Partway through building this, Groq decommissioned that model — the API started returning a `model_decommissioned` error. I switched to `llama-3.3-70b-versatile`, which the brief already lists as an acceptable alternative.

## How the LangGraph agent is structured

Every incoming message — typed, spoken, or OCR'd from an uploaded image — goes through the same graph, defined in `backend/app/graph.py`:

1. An intent-detection node classifies the message into one of several intents: logging a new interaction, correcting an existing field, requesting a summary, scheduling a follow-up, asking for a recommendation, or clearing the form.
2. Based on that classification, the graph routes to exactly one tool node.
3. That tool calls Groq with a prompt constrained to return structured JSON, and merges only the relevant fields back into the shared form state.
4. The updated form, a natural-language reply, and a trace of what the agent did are returned to the frontend.

There's a floating "LangGraph Agent" panel in the UI that shows this trace as it happens — which intent was detected, which tool ran, what it extracted. I added this mainly so it's visible during the demo that this isn't just a single LLM call per message; there's an actual routing decision happening each time. It's draggable and can be minimized, since it was blocking the chat panel in earlier versions.

### The five required tools, plus two I added

| Tool | What it does |
|---|---|
| Log Interaction | Extracts multiple fields from one message — HCP name, hospital, topics discussed, sentiment, and so on. |
| Edit Interaction | Detects that a message is a correction to something already logged, and updates only that field. If it can't tell which field is meant, it asks. |
| Summarize Interaction | Writes a short CRM-style summary and places it in the Outcomes field. |
| Schedule Follow-up | Extracts a follow-up date, resolving relative phrases like "next Tuesday" or "day after tomorrow" against the actual current date rather than leaving them as literal text. |
| Recommend Next Best Action | Looks at the full interaction and suggests concrete next steps (send brochure, schedule demo, etc.). |
| Clear Form *(added)* | Resets every field. I added this after testing — there was no way to correct a bad entry short of restarting the backend. |
| Clear Field *(added)* | Same idea, but for a single named field only. |

## Additional features beyond the base requirements

**Voice input.** Hold the mic button and speak; it uses the browser's built-in Web Speech API, so there's no additional backend work involved. I made it push-to-talk rather than a toggle, since that felt closer to how voice input works in tools like the Claude app, and made it easier to correct a mistake mid-sentence without having to tap twice.

**Photo upload / OCR.** Clicking the paperclip icon lets a rep upload a photo of handwritten or printed meeting notes. This runs through Tesseract OCR locally on the backend, and the extracted text is passed through the same Log Interaction tool used for typed messages — so a photo of notes fills the form the same way a typed sentence would. The uploaded image is also shown in the chat and can be clicked to view full-size, so it's clear what the AI was reading from.

## Project structure

```
ai-crm/
├── backend/
│   ├── app/
│   │   ├── main.py          — FastAPI routes: /chat, /ocr, /interaction, /interactions
│   │   ├── graph.py         — the LangGraph agent itself: state, intent detection, all tools
│   │   ├── llm.py           — Groq client wrapper, forces JSON-only responses
│   │   ├── ocr.py           — Tesseract wrapper for the photo upload feature
│   │   ├── memory_store.py  — in-memory store standing in for a real database
│   │   └── schemas.py       — pydantic models for the form and chat request/response
│   ├── requirements.txt
│   └── .env.example         — copy to .env and add a Groq API key
└── frontend/
    ├── src/
    │   ├── components/
    │   │   ├── FormPanel.jsx   — the structured form, left side
    │   │   └── ChatPanel.jsx   — chat, mic input, file upload, and the agent trace panel
    │   ├── store/              — Redux slice and store shared by both panels
    │   ├── api.js
    │   └── App.jsx
    └── package.json
```

## Running it locally

Requires Node.js, Python 3.10+, a Groq API key from console.groq.com, and Tesseract OCR if you want the photo upload feature to work.

**Backend:**
```bash
cd backend
python -m venv venv
source venv/bin/activate       # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env           # add your Groq key to .env
uvicorn app.main:app --reload
```

If Tesseract isn't on your system PATH (this is common on Windows), open `app/ocr.py` and point to it directly:
```python
pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
```

**Frontend:**
```bash
cd frontend
npm install
npm start
```

Backend serves on `localhost:8000`, frontend on `localhost:3000`.

## Suggested walkthrough

This is roughly the sequence I used while testing, and what I'd recommend for a demo:

1. "I met Dr Smith today at Apollo Hospital. We discussed Product X. He was interested and requested brochures." — fills most of the form in one message.
2. "Sorry, it was Product Y." — only the topics field changes.
3. "Schedule another meeting next Friday." — follow-up date is set, resolved to a real calendar date.
4. "Give me a CRM summary." — writes a short summary into Outcomes.
5. "What should I do next?" — recommendations appear below the chat.
6. "Clear the form." — resets everything.
7. Hold the mic and speak a sentence — it transcribes into the input.
8. Upload a photo of some notes — it OCRs and fills the form the same way.

## Known limitations / what I'd do with more time

- No real persistence — everything is lost on backend restart, since it's using an in-memory store rather than Postgres/MySQL as specified.
- The clarification flow (when Edit Interaction can't tell which field is meant) asks a question, but doesn't yet track that it's waiting on an answer to that specific question — the next message is classified fresh rather than treated as a direct reply.
- Sentiment is currently extracted only as a side effect of Log Interaction, rather than as its own dedicated tool, which the assignment mentions as a bonus option.
- Large uploaded photos are downscaled before OCR to keep processing time reasonable, but there's no progress indicator during that step — it can still take several seconds on a large image.
