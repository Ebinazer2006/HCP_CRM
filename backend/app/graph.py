from typing import TypedDict
from datetime import date, timedelta
from langgraph.graph import StateGraph, END
from .llm import ask_json


class AgentState(TypedDict):
    message: str
    form: dict
    chat_history: list
    intent: str
    reply: str
    trace: list
    recommendations: list


ALL_FIELDS = [
    "hcp_name", "interaction_type", "date", "time", "attendees",
    "topics_discussed", "materials_shared", "samples_distributed",
    "sentiment", "outcomes", "follow_up", "notes",
]


def _date_context() -> str:
    """Pre-computes real calendar dates so the LLM never has to do date math itself —
    it just picks the right one out of this table."""
    today = date.today()
    return f"""
Reference dates (already computed — use these verbatim, do not calculate your own):
- today = {today.isoformat()}
- yesterday = {(today - timedelta(days=1)).isoformat()}
- day before yesterday = {(today - timedelta(days=2)).isoformat()}
- tomorrow = {(today + timedelta(days=1)).isoformat()}
- day after tomorrow = {(today + timedelta(days=2)).isoformat()}
- this Monday..Sunday and "next <weekday>" should be computed relative to today ({today.strftime('%A')}, {today.isoformat()}).

Rules for any date/follow_up field:
- Always output an actual calendar date in YYYY-MM-DD format.
- Never output the literal words "today", "tomorrow", "yesterday", "next Friday", etc.
- If the user gives no date at all, leave the field out of your JSON entirely (do not guess).
"""


# ---------- Node: Intent Detection ----------
def detect_intent(state: AgentState) -> AgentState:
    prompt = f"""
You are an intent classifier for a healthcare CRM assistant.
Current form state: {state['form']}
User message: "{state['message']}"

Classify the user's intent into exactly one of:
- LOG_INTERACTION (new interaction details being described)
- EDIT_INTERACTION (correcting/changing a previously stated field)
- SUMMARIZE (user wants a summary of the interaction)
- SCHEDULE_FOLLOWUP (user wants to set/change a follow-up date/action)
- RECOMMEND_ACTION (user asks what to do next)
- CLEAR_FORM (user wants to clear/reset/delete/erase all fields or the whole form —
  e.g. "clear the form", "delete everything", "start over", "reset")
- CLEAR_FIELD (user wants to delete/clear ONE specific field only —
  e.g. "clear the notes", "delete the follow-up date", "remove the sentiment")
- CLARIFY_NEEDED (message is ambiguous, e.g. could apply to multiple fields)

Return JSON: {{"intent": "<ONE_OF_ABOVE>"}}
"""
    result = ask_json(prompt)
    state["intent"] = result.get("intent", "LOG_INTERACTION")
    state["trace"].append(f"Intent: {state['intent']}")
    return state


# ---------- Tool 1: Log Interaction ----------
def log_interaction(state: AgentState) -> AgentState:
    prompt = f"""
Extract HCP interaction details from this message and merge with existing form data.
{_date_context()}

Field-specific guidance:
- hcp_name: the Healthcare Professional's name. The user may refer to them casually —
  "doc", "doctor", "dr", "the doctor", "physician" all mean the same thing as "HCP".
  E.g. "doc name is Ajay" or "doctor is Ajay" or "met Ajay today" should all set
  hcp_name to "Dr Ajay" (add the "Dr" prefix if not already present, unless it's
  clearly a first name only with no title implied — use your judgement).
- interaction_type: infer from context — "met", "visited" → Meeting; "called" → Call;
  "emailed" → Email. Default to Meeting if unclear but an interaction is described.
- sentiment: infer from tone even if not explicitly stated as Positive/Neutral/Negative
  (e.g. "he was excited" → Positive, "he refused to talk" → Negative).

Existing form: {state['form']}
Message: "{state['message']}"

Fields to extract (only include fields you can find/infer, leave others untouched):
hcp_name, interaction_type (Meeting/Call/Email), date, time, attendees,
topics_discussed, materials_shared, samples_distributed,
sentiment (Positive/Neutral/Negative), outcomes, follow_up, notes

Return JSON with only the fields you extracted, e.g. {{"hcp_name": "Dr Smith", "topics_discussed": "Product X"}}
"""
    updates = ask_json(prompt)
    state["form"].update({k: v for k, v in updates.items() if v})
    state["trace"].append(f"Tool: Log Interaction — extracted {list(updates.keys())}")

    if updates:
        captured = ", ".join(f"{k.replace('_', ' ')}: {v}" for k, v in updates.items())
        state["reply"] = f"Got it — logged {captured}."
    else:
        state["reply"] = "I couldn't extract any details from that — could you rephrase?"
    return state


# ---------- Tool 2: Edit Interaction ----------
def edit_interaction(state: AgentState) -> AgentState:
    prompt = f"""
The user is CORRECTING a previously entered value. Identify exactly which single field
changes and its new value. Do not touch other fields.
{_date_context()}
Existing form: {state['form']}
Correction message: "{state['message']}"

Return JSON with ONLY the one changed field, e.g. {{"topics_discussed": "Product Y"}}
If genuinely ambiguous which field to change, return {{"ambiguous": true, "question": "..."}}
"""
    updates = ask_json(prompt)
    if updates.get("ambiguous"):
        state["reply"] = updates.get("question", "Which field should I update?")
        state["trace"].append("Tool: Edit Interaction — clarification needed")
        return state
    state["form"].update(updates)
    state["trace"].append(f"Tool: Edit Interaction — updated {list(updates.keys())}")
    field = next(iter(updates), None)
    if field:
        state["reply"] = f"Updated {field.replace('_', ' ')} to '{updates.get(field)}'."
    else:
        state["reply"] = "I couldn't tell what to change — could you rephrase the correction?"
    return state


# ---------- Tool 3: Summarize Interaction ----------
def summarize_interaction(state: AgentState) -> AgentState:
    prompt = f"""
Write a concise, professional 2-3 sentence CRM summary from this interaction data:
{state['form']}
Return JSON: {{"outcomes": "<summary text>"}}
"""
    updates = ask_json(prompt)
    if updates.get("outcomes"):
        state["form"]["outcomes"] = updates["outcomes"]
    state["trace"].append("Tool: Summarize Interaction")
    state["reply"] = updates.get(
        "outcomes",
        "I don't have enough logged yet to summarize — try logging an interaction first.",
    )
    return state


# ---------- Tool 4: Schedule Follow-up ----------
def schedule_followup(state: AgentState) -> AgentState:
    prompt = f"""
Extract or infer a follow-up action/date from this message.
{_date_context()}
Message: "{state['message']}"
Return JSON: {{"follow_up": "<concise follow-up description including the resolved YYYY-MM-DD date>"}}
"""
    updates = ask_json(prompt)
    if updates.get("follow_up"):
        state["form"]["follow_up"] = updates["follow_up"]
        state["reply"] = f"Follow-up set: {updates['follow_up']}"
    else:
        state["reply"] = "I couldn't figure out a follow-up date from that — try something like 'schedule a visit next Tuesday'."
    state["trace"].append("Tool: Schedule Follow-up")
    return state


# ---------- Tool 5: Recommend Next Best Action ----------
def recommend_action(state: AgentState) -> AgentState:
    prompt = f"""
Based on this HCP interaction, recommend 2-4 concrete next best actions for the sales rep.
Interaction: {state['form']}
Return JSON: {{"recommendations": ["Send product brochure", "Schedule product demo", ...]}}
"""
    result = ask_json(prompt)
    recs = result.get("recommendations", [])
    state["recommendations"] = recs
    state["trace"].append("Tool: Recommend Next Best Action")
    if recs:
        state["reply"] = "Here's what I'd suggest doing next — see the recommendations below."
    else:
        state["reply"] = "I need a bit more logged about the interaction before I can recommend next steps."
    return state


# ---------- Tool 6: Clear Form (reset everything) ----------
def clear_form(state: AgentState) -> AgentState:
    interaction_id = state["form"].get("id")  # keep the same record id
    state["form"] = {field: "" for field in ALL_FIELDS}
    state["form"]["id"] = interaction_id
    state["recommendations"] = []
    state["trace"].append("Tool: Clear Form — reset all fields")
    state["reply"] = "Cleared the whole form. Ready for a new interaction whenever you are."
    return state


# ---------- Tool 7: Clear a single field ----------
def clear_field(state: AgentState) -> AgentState:
    prompt = f"""
The user wants to clear/delete/remove the value of exactly ONE field in this form.
Valid field names: {ALL_FIELDS}
Existing form: {state['form']}
Message: "{state['message']}"

Return JSON: {{"field": "<one_of_the_valid_field_names>"}}
If you can't tell which field, return {{"ambiguous": true, "question": "..."}}
"""
    result = ask_json(prompt)
    if result.get("ambiguous") or "field" not in result:
        state["reply"] = result.get("question", "Which field should I clear?")
        state["trace"].append("Tool: Clear Field — clarification needed")
        return state

    field = result["field"]
    if field in ALL_FIELDS:
        state["form"][field] = ""
        state["trace"].append(f"Tool: Clear Field — cleared '{field}'")
        state["reply"] = f"Cleared {field.replace('_', ' ')}."
    else:
        state["trace"].append("Tool: Clear Field — unrecognized field name")
        state["reply"] = "I didn't recognize that field name — could you say it differently?"
    return state


def route(state: AgentState) -> str:
    return state["intent"]


def build_graph():
    g = StateGraph(AgentState)
    g.add_node("detect_intent", detect_intent)
    g.add_node("LOG_INTERACTION", log_interaction)
    g.add_node("EDIT_INTERACTION", edit_interaction)
    g.add_node("SUMMARIZE", summarize_interaction)
    g.add_node("SCHEDULE_FOLLOWUP", schedule_followup)
    g.add_node("RECOMMEND_ACTION", recommend_action)
    g.add_node("CLEAR_FORM", clear_form)
    g.add_node("CLEAR_FIELD", clear_field)
    g.add_node("CLARIFY_NEEDED", edit_interaction)

    g.set_entry_point("detect_intent")
    g.add_conditional_edges(
        "detect_intent",
        route,
        {
            "LOG_INTERACTION": "LOG_INTERACTION",
            "EDIT_INTERACTION": "EDIT_INTERACTION",
            "SUMMARIZE": "SUMMARIZE",
            "SCHEDULE_FOLLOWUP": "SCHEDULE_FOLLOWUP",
            "RECOMMEND_ACTION": "RECOMMEND_ACTION",
            "CLEAR_FORM": "CLEAR_FORM",
            "CLEAR_FIELD": "CLEAR_FIELD",
            "CLARIFY_NEEDED": "CLARIFY_NEEDED",
        },
    )
    for node in [
        "LOG_INTERACTION", "EDIT_INTERACTION", "SUMMARIZE", "SCHEDULE_FOLLOWUP",
        "RECOMMEND_ACTION", "CLEAR_FORM", "CLEAR_FIELD", "CLARIFY_NEEDED",
    ]:
        g.add_edge(node, END)

    return g.compile()


agent_graph = build_graph()
