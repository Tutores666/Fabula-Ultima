import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import ActionApp from "./ActionApp";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <ActionApp />
  </StrictMode>
);
