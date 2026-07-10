import { createSlice } from "@reduxjs/toolkit";

const initialForm = {
  id: null,
  hcp_name: "",
  interaction_type: "",
  date: "",
  time: "",
  attendees: "",
  topics_discussed: "",
  materials_shared: "",
  samples_distributed: "",
  sentiment: "",
  outcomes: "",
  follow_up: "",
  notes: "",
};

const interactionSlice = createSlice({
  name: "interaction",
  initialState: {
    form: initialForm,
    chatHistory: [],
    agentTrace: [],
    recommendations: [],
  },
  reducers: {
    updateField: (state, action) => {
      const { field, value } = action.payload;
      state.form[field] = value;
    },
    mergeFormFromAI: (state, action) => {
      state.form = { ...state.form, ...action.payload };
    },
    addChatMessage: (state, action) => {
      state.chatHistory.push(action.payload);
    },
    setAgentTrace: (state, action) => {
      state.agentTrace = action.payload;
    },
    setRecommendations: (state, action) => {
      state.recommendations = action.payload;
    },
  },
});

export const {
  updateField,
  mergeFormFromAI,
  addChatMessage,
  setAgentTrace,
  setRecommendations,
} = interactionSlice.actions;

export default interactionSlice.reducer;
