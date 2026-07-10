import json
from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware

from .schemas import ChatRequest, ChatResponse, FormState
from .graph import agent_graph, log_interaction
from .ocr import extract_text_from_image
from . import memory_store

app = FastAPI(title="AI-First CRM - HCP Module")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest):
    state = {
        "message": req.message,
        "form": req.current_state.dict(),
        "chat_history": req.chat_history,
        "intent": "",
        "reply": "",
        "trace": [],
        "recommendations": [],
    }
    result = agent_graph.invoke(state)

    saved = memory_store.save_interaction(result["form"])

    return ChatResponse(
        reply=result["reply"],
        updated_state=FormState(**saved),
        agent_trace=result["trace"],
        recommendations=result["recommendations"],
    )


@app.post("/ocr", response_model=ChatResponse)
async def ocr_and_log(file: UploadFile = File(...), current_state: str = ""):
    """
    Accepts an uploaded image (e.g. a photo/scan of Minutes of Meeting),
    OCRs it with Tesseract, then feeds the extracted text through the same
    LangGraph Log Interaction tool used for typed/spoken messages.
    """
    file_bytes = await file.read()
    extracted_text = extract_text_from_image(file_bytes)

    base_form = json.loads(current_state) if current_state else FormState().dict()

    if not extracted_text:
        return ChatResponse(
            reply="I couldn't read any text from that image — try a clearer photo or scan.",
            updated_state=FormState(**base_form),
            agent_trace=["Tool: OCR — no text detected"],
            recommendations=[],
        )

    state = {
        "message": extracted_text,
        "form": base_form,
        "chat_history": [],
        "intent": "",
        "reply": "",
        "trace": [f"Tool: OCR — extracted {len(extracted_text)} characters from image"],
        "recommendations": [],
    }
    state = log_interaction(state)  # feed OCR'd text straight into Log Interaction

    saved = memory_store.save_interaction(state["form"])

    return ChatResponse(
        reply=f"Read the document and logged: {state['reply']}",
        updated_state=FormState(**saved),
        agent_trace=state["trace"],
        recommendations=[],
    )


@app.post("/interaction", response_model=FormState)
def save_interaction(state: FormState):
    saved = memory_store.save_interaction(state.dict())
    return FormState(**saved)


@app.get("/interaction/{interaction_id}", response_model=FormState)
def get_interaction(interaction_id: str):
    row = memory_store.get_interaction(interaction_id)
    if not row:
        return FormState()
    return FormState(**row)


@app.get("/interactions", response_model=list[FormState])
def list_interactions():
    return [FormState(**row) for row in memory_store.list_interactions()]


@app.get("/")
def root():
    return {"status": "ok", "message": "AI-First CRM backend running"}
