import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { initAuth } from "./domains/auth";
import { APP_VERSION } from "./domains/version";
import { initTheme } from "./lib/theme";
import "./styles/global.css";

console.info(`Quillbert v${APP_VERSION}`);

initAuth();
initTheme();

const queryClient = new QueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
