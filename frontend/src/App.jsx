import { Provider } from "react-redux";
import { store } from "./store/store";
import FormPanel from "./components/FormPanel";
import ChatPanel from "./components/ChatPanel";

export default function App() {
  return (
    <Provider store={store}>
      <div style={{ fontFamily: "Inter, sans-serif" }}>
        <header style={{ padding: "16px 24px", borderBottom: "1px solid #eee" }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>Log Interaction — HCP Module</h1>
        </header>
        <div style={{ display: "flex", height: "calc(100vh - 60px)" }}>
          <FormPanel />
          <ChatPanel />
        </div>
      </div>
    </Provider>
  );
}
