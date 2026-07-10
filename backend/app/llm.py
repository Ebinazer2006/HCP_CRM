import os
import json
from langchain_groq import ChatGroq
from dotenv import load_dotenv

load_dotenv()

# NOTE: gemma2-9b-it was decommissioned by Groq — switched to llama-3.3-70b-versatile,
# which was already listed as an acceptable alternative in the assignment brief.
llm = ChatGroq(
    model="llama-3.3-70b-versatile",
    groq_api_key=os.getenv("GROQ_API_KEY"),
    temperature=0.2,
)


def ask_json(prompt: str) -> dict:
    """Call Groq and force JSON-only output. Returns {} on parse failure."""
    full_prompt = (
        prompt
        + "\n\nRespond with ONLY valid JSON. No markdown fences, no preamble, no explanation."
    )
    resp = llm.invoke(full_prompt)
    text = resp.content.strip()

    if text.startswith("```"):
        text = text.strip("`")
        if text.startswith("json"):
            text = text[4:]

    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return {}
