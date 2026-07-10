from pydantic import BaseModel
from typing import Optional


class FormState(BaseModel):
    id: Optional[str] = None
    hcp_name: str = ""
    interaction_type: str = ""
    date: str = ""
    time: str = ""
    attendees: str = ""
    topics_discussed: str = ""
    materials_shared: str = ""
    samples_distributed: str = ""
    sentiment: str = ""
    outcomes: str = ""
    follow_up: str = ""
    notes: str = ""


class ChatRequest(BaseModel):
    message: str
    current_state: FormState
    chat_history: list[dict] = []


class ChatResponse(BaseModel):
    reply: str
    updated_state: FormState
    agent_trace: list[str] = []
    recommendations: list[str] = []
