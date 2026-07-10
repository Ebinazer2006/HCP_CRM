import { useState, useRef, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  mergeFormFromAI,
  addChatMessage,
  setAgentTrace,
  setRecommendations,
} from "../store/interactionSlice";
import { sendChatMessage, uploadImageForOCR } from "../api";

// Created once at module load — never recreated on re-render or remount.
let sharedRecognition = null;
function getRecognition() {
  if (sharedRecognition) return sharedRecognition;
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return null;

  const recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.lang = "en-US";
  sharedRecognition = recognition;
  return recognition;
}

// ---------- Icons (inline SVG, no extra deps) ----------
const IconBrain = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 2a4 4 0 0 0-4 4v1a3 3 0 0 0-2 5v1a3 3 0 0 0 2 2.8V17a4 4 0 0 0 8 0v-1.2a3 3 0 0 0 2-2.8v-1a3 3 0 0 0-2-5V6a4 4 0 0 0-4-4Z" />
  </svg>
);
const IconCheck = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const IconClose = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

// ---------- Draggable floating trace panel ----------
function DraggableTracePanel({ trace, onClose }) {
  const [pos, setPos] = useState({ x: window.innerWidth - 360, y: 90 });
  const [dragging, setDragging] = useState(false);
  const offset = useRef({ x: 0, y: 0 });

  const onMouseDown = (e) => {
    setDragging(true);
    offset.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
  };

  useEffect(() => {
    const onMouseMove = (e) => {
      if (!dragging) return;
      setPos({ x: e.clientX - offset.current.x, y: e.clientY - offset.current.y });
    };
    const onMouseUp = () => setDragging(false);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [dragging]);

  if (trace.length === 0) return null;

  return (
    <div
      style={{
        position: "fixed",
        left: pos.x,
        top: pos.y,
        width: 300,
        background: "#0B0F19",
        border: "1px solid #1F2937",
        borderRadius: 14,
        boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
        fontFamily: "Inter, sans-serif",
        zIndex: 1000,
        userSelect: dragging ? "none" : "auto",
        overflow: "hidden",
      }}
    >
      <div
        onMouseDown={onMouseDown}
        style={{
          cursor: dragging ? "grabbing" : "grab",
          padding: "10px 14px",
          background: "linear-gradient(135deg, #1E293B, #0F172A)",
          borderBottom: "1px solid #1F2937",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#93C5FD" }}>
          <IconBrain />
          <span style={{ fontSize: 12.5, fontWeight: 600, color: "#E5E7EB", letterSpacing: 0.2 }}>
            LangGraph Agent
          </span>
        </div>
        <button
          onClick={onClose}
          style={{
            background: "none",
            border: "none",
            color: "#6B7280",
            cursor: "pointer",
            padding: 2,
            display: "flex",
          }}
        >
          <IconClose />
        </button>
      </div>
      <div style={{ padding: "12px 14px", maxHeight: 220, overflowY: "auto" }}>
        {trace.map((t, i) => {
          const isIntent = t.startsWith("Intent:");
          return (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                padding: "5px 0",
                fontSize: 12.5,
              }}
            >
              <span style={{ color: "#22C55E", marginTop: 2, flexShrink: 0 }}>
                <IconCheck />
              </span>
              <span style={{ color: isIntent ? "#93C5FD" : "#D1D5DB", lineHeight: 1.4 }}>
                {t}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ChatPanel() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [showTrace, setShowTrace] = useState(true);
  const [expandedImage, setExpandedImage] = useState(null);
  const isListeningRef = useRef(false);
  const handlersRef = useRef({ onResult: null, onEnd: null, onError: null });
  const fileInputRef = useRef(null);
  const dispatch = useDispatch();
  const { form, chatHistory, agentTrace, recommendations } = useSelector(
    (s) => s.interaction
  );

  const detachHandlers = (recognition) => {
    const { onResult, onEnd, onError } = handlersRef.current;
    if (onResult) recognition.removeEventListener("result", onResult);
    if (onEnd) recognition.removeEventListener("end", onEnd);
    if (onError) recognition.removeEventListener("error", onError);
    handlersRef.current = { onResult: null, onEnd: null, onError: null };
  };

  const startListening = () => {
    const recognition = getRecognition();
    if (!recognition) {
      alert("Voice input isn't supported in this browser — try Chrome or Edge.");
      return;
    }
    if (isListeningRef.current) return;

    const onResult = (event) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          transcript += event.results[i][0].transcript;
        }
      }
      if (transcript.trim()) {
        setInput((prev) => (prev ? prev + " " + transcript.trim() : transcript.trim()));
      }
    };
    const onEnd = () => {
      detachHandlers(recognition);
      isListeningRef.current = false;
      setListening(false);
    };
    const onError = () => {
      detachHandlers(recognition);
      isListeningRef.current = false;
      setListening(false);
    };

    handlersRef.current = { onResult, onEnd, onError };
    recognition.addEventListener("result", onResult);
    recognition.addEventListener("end", onEnd);
    recognition.addEventListener("error", onError);

    try {
      recognition.start();
      isListeningRef.current = true;
      setListening(true);
    } catch (e) {
      detachHandlers(recognition);
    }
  };

  const stopListening = () => {
    if (!isListeningRef.current) return;
    const recognition = getRecognition();
    if (recognition) recognition.stop();
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;
    const userMessage = input;
    dispatch(addChatMessage({ role: "user", text: userMessage }));
    setInput("");
    setLoading(true);
    setShowTrace(true);
    try {
      const res = await sendChatMessage(userMessage, form, chatHistory);
      dispatch(mergeFormFromAI(res.updated_state));
      dispatch(addChatMessage({ role: "ai", text: res.reply }));
      dispatch(setAgentTrace(res.agent_trace));
      dispatch(setRecommendations(res.recommendations));
    } catch (err) {
      dispatch(
        addChatMessage({ role: "ai", text: "Error reaching backend — is it running on :8000?" })
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    dispatch(
      addChatMessage({
        role: "user",
        text: `Uploaded: ${file.name}`,
        imageUrl: previewUrl,
      })
    );

    setOcrLoading(true);
    setShowTrace(true);
    try {
      const res = await uploadImageForOCR(file, form);
      dispatch(mergeFormFromAI(res.updated_state));
      dispatch(addChatMessage({ role: "ai", text: res.reply }));
      dispatch(setAgentTrace(res.agent_trace));
    } catch (err) {
      dispatch(
        addChatMessage({ role: "ai", text: "Couldn't process that image — is the backend running?" })
      );
    } finally {
      setOcrLoading(false);
      e.target.value = "";
    }
  };

  return (
    <div style={{ flex: 1, padding: 24, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h2 style={{ margin: 0 }}>AI Assistant</h2>
        {agentTrace.length > 0 && !showTrace && (
          <button
            onClick={() => setShowTrace(true)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12,
              background: "#0B0F19",
              color: "#93C5FD",
              border: "1px solid #1F2937",
              borderRadius: 8,
              padding: "6px 12px",
              cursor: "pointer",
              fontFamily: "Inter, sans-serif",
              fontWeight: 500,
            }}
          >
            <IconBrain /> Show agent trace
          </button>
        )}
      </div>

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          border: "1px solid #eee",
          borderRadius: 10,
          padding: 14,
          marginBottom: 14,
          minHeight: 200,
        }}
      >
        {chatHistory.length === 0 && (
          <p style={{ color: "#999", fontSize: 14 }}>
            Try: "I met Dr Smith today at Apollo Hospital. We discussed Product X.
            He was interested and requested brochures." Hold the mic and talk, or
            attach a photo of meeting notes.
          </p>
        )}
        {chatHistory.map((m, i) => (
          <div key={i} style={{ margin: "8px 0", textAlign: m.role === "user" ? "right" : "left" }}>
            {m.imageUrl && (
              <div style={{ marginBottom: 6 }}>
                <img
                  src={m.imageUrl}
                  alt="Uploaded document"
                  onClick={() => setExpandedImage(m.imageUrl)}
                  style={{
                    maxWidth: "100%",
                    width: 380,
                    borderRadius: 12,
                    border: "1px solid #ddd",
                    display: "block",
                    marginLeft: m.role === "user" ? "auto" : 0,
                    cursor: "zoom-in",
                  }}
                />
              </div>
            )}
            <span
              style={{
                display: "inline-block",
                padding: "9px 13px",
                borderRadius: 12,
                maxWidth: "80%",
                fontSize: 14,
                background: m.role === "user" ? "#DCEEFF" : "#F1F1F1",
              }}
            >
              {m.text}
            </span>
          </div>
        ))}
        {loading && <div style={{ color: "#999", fontSize: 13 }}>Agent is thinking…</div>}
        {ocrLoading && <div style={{ color: "#999", fontSize: 13 }}>Reading document…</div>}
      </div>

      {recommendations.length > 0 && (
        <div style={{ marginBottom: 14, fontSize: 14 }}>
          <strong>Recommended Next Actions:</strong>
          <ul style={{ margin: "6px 0 0 18px" }}>
            {recommendations.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        <input
          type="file"
          accept="image/*"
          ref={fileInputRef}
          onChange={handleFileSelect}
          style={{ display: "none" }}
        />
        <button
          onClick={() => fileInputRef.current.click()}
          disabled={ocrLoading}
          title="Upload a photo/scan of meeting notes"
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: "none",
            background: ocrLoading ? "#93c5fd" : "#f1f1f1",
            color: "#333",
            fontSize: 18,
            cursor: ocrLoading ? "wait" : "pointer",
            flexShrink: 0,
          }}
        >
          {ocrLoading ? "..." : "\ud83d\udcce"}
        </button>

        <button
          onMouseDown={startListening}
          onMouseUp={stopListening}
          onMouseLeave={stopListening}
          onTouchStart={startListening}
          onTouchEnd={stopListening}
          title="Hold to talk"
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: "none",
            background: listening ? "#22c55e" : "#f1f1f1",
            color: listening ? "white" : "#333",
            fontSize: 18,
            cursor: "pointer",
            flexShrink: 0,
            transform: listening ? "scale(1.1)" : "scale(1)",
            transition: "all 0.15s ease",
            animation: listening ? "pulse 1s infinite" : "none",
          }}
        >
          {"\ud83c\udfa4"}
        </button>

        <input
          style={{
            flex: 1,
            padding: 11,
            borderRadius: 8,
            border: "1px solid #ccc",
            fontFamily: "Inter, sans-serif",
            fontSize: 14,
          }}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSend()}
          placeholder={listening ? "Listening… hold and speak" : "Type a message…"}
        />
        <button
          onClick={handleSend}
          disabled={loading}
          style={{
            padding: "0 20px",
            borderRadius: 8,
            border: "none",
            background: "#2563eb",
            color: "white",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Send
        </button>
      </div>

      {showTrace && (
        <DraggableTracePanel trace={agentTrace} onClose={() => setShowTrace(false)} />
      )}

      {expandedImage && (
        <div
          onClick={() => setExpandedImage(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.85)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 2000,
            cursor: "zoom-out",
            padding: 24,
          }}
        >
          <img
            src={expandedImage}
            alt="Full size"
            style={{
              maxWidth: "90vw",
              maxHeight: "90vh",
              borderRadius: 8,
              boxShadow: "0 20px 60px rgba(0,0,0,0.5)",
            }}
          />
        </div>
      )}

      <style>{`
        @keyframes pulse {
          0% { box-shadow: 0 0 0 0 rgba(34,197,94,0.5); }
          70% { box-shadow: 0 0 0 10px rgba(34,197,94,0); }
          100% { box-shadow: 0 0 0 0 rgba(34,197,94,0); }
        }
      `}</style>
    </div>
  );
}
