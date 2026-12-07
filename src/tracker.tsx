import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import TrackerApp from "./TrackerApp";

document.documentElement.classList.add("action-page");

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <TrackerApp />
  </StrictMode>
);
