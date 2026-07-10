import { useDispatch, useSelector } from "react-redux";
import { updateField } from "../store/interactionSlice";

const FIELDS = [
  ["hcp_name", "HCP Name"],
  ["interaction_type", "Interaction Type"],
  ["date", "Date"],
  ["time", "Time"],
  ["attendees", "Attendees"],
  ["topics_discussed", "Topics Discussed"],
  ["materials_shared", "Materials Shared"],
  ["samples_distributed", "Samples Distributed"],
  ["sentiment", "HCP Sentiment"],
  ["outcomes", "Outcomes"],
  ["follow_up", "Follow-up Actions"],
  ["notes", "Notes"],
];

export default function FormPanel() {
  const form = useSelector((s) => s.interaction.form);
  const dispatch = useDispatch();

  return (
    <div style={{ flex: 1, padding: 24, overflowY: "auto", borderRight: "1px solid #eee" }}>
      <h2 style={{ marginBottom: 20 }}>CRM Form</h2>
      {FIELDS.map(([key, label]) => (
        <div key={key} style={{ marginBottom: 14 }}>
          <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
            {label}
          </label>
          <input
            style={{
              width: "100%",
              padding: 9,
              borderRadius: 6,
              border: "1px solid #ccc",
              fontFamily: "Inter, sans-serif",
              fontSize: 14,
              boxSizing: "border-box",
            }}
            value={form[key] || ""}
            onChange={(e) => dispatch(updateField({ field: key, value: e.target.value }))}
          />
        </div>
      ))}
    </div>
  );
}
