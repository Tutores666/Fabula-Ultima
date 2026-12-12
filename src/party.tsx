import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import PartyApp from "./PartyApp";

document.documentElement.classList.add("action-page");

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <PartyApp />
  </StrictMode>
);
