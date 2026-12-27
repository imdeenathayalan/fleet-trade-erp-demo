import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MotionConfig } from "motion/react";
import App from "./App";
import "./index.css";

window.addEventListener("vite:preloadError", () => {
  const guardKey = "inaivo_chunk_reload";
  if (!sessionStorage.getItem(guardKey)) {
    sessionStorage.setItem(guardKey, "1");
    window.location.reload();
  }
});

// Open native calendar picker when clicking anywhere inside a date input
document.addEventListener("click", (event) => {
  const target = event.target;
  if (
    target instanceof HTMLInputElement &&
    (target.type === "date" || target.type === "datetime-local" || target.type === "month")
  ) {
    try {
      target.showPicker?.();
    } catch {
      // Ignore if browser blocks showPicker or picker is already open
    }
  }
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </BrowserRouter>
  </StrictMode>,
);
