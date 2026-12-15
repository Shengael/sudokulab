import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { Games } from "./navigation.tsx";
import { Sudoku } from "./sudoku.tsx";
import "./style.css";
import "./game.css";

const Learning = lazy(() => import("./learning.tsx").then(({ Learning }) => ({ default: Learning })));
const History = lazy(() => import("./history.tsx").then(({ History }) => ({ default: History })));
const section = new URLSearchParams(location.search);
createRoot(document.getElementById("root")!).render(
  <Suspense fallback={<main className="shell"><h1>Sudoku Lab</h1><p role="status">Chargement…</p></main>}>
    {section.has("learning") ? <Learning /> : section.has("history") ? <History /> :
      section.has("games") ? <Games /> : <Sudoku />}
  </Suspense>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("./sw.js").catch(() => {
    // The local game works on an open page if the browser cannot cache the shell.
  });
}
