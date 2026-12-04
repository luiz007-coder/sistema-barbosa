import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/source-serif-4/400.css";
import "@fontsource/source-serif-4/500.css";
import "@fontsource/source-serif-4/600.css";
import "./styles.css";
import App from "./App";
import { SettingsProvider } from "./lib/settings";
import { FeedbackProvider } from "./components/ui";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <SettingsProvider>
      <FeedbackProvider>
        <App />
      </FeedbackProvider>
    </SettingsProvider>
  </React.StrictMode>
);
