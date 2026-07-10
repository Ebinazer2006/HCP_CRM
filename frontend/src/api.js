const BASE_URL = "http://localhost:8000";

export async function sendChatMessage(message, currentState, chatHistory) {
  const res = await fetch(`${BASE_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      current_state: currentState,
      chat_history: chatHistory,
    }),
  });
  return res.json();
}

export async function saveInteraction(state) {
  const res = await fetch(`${BASE_URL}/interaction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
  return res.json();
}

export async function uploadImageForOCR(file, currentState) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("current_state", JSON.stringify(currentState));

  const res = await fetch(`${BASE_URL}/ocr`, {
    method: "POST",
    body: formData,
  });
  return res.json();
}
