import type { ReactNode } from "react";

const paths = {
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  trophy: <path d="M7 3h10v7a5 5 0 0 1-10 0V3ZM7 5H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 4v5m-4 1h8" />,
  pause: <><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></>,
  resume: <path d="m8 5 12 7-12 7Z" />,
  hint: <><path d="M9 18h6M10 22h4M9 15c0-2-3-3-3-7a6 6 0 1 1 12 0c0 4-3 5-3 7" /></>,
  flag: <path d="M5 22V3m0 1c5-5 9 5 14 0v11c-5 5-9-5-14 0" />,
  journal: <><path d="M6 3h13a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM2 7h5M2 12h5M2 17h5M10 8h6m-6 4h6m-6 4h4" /></>,
  erase: <path d="m9 20-5-5a2 2 0 0 1 0-3l8-8a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-8 8H9Zm-2-11 8 8m-3 3h9" />,
  undo: <path d="m9 5-5 5 5 5m-5-5h10a5 5 0 0 1 5 5v4" />,
  redo: <path d="m15 5 5 5-5 5m5-5H10a5 5 0 0 0-5 5v4" />,
} satisfies Record<string, ReactNode>;

export function GameIcon({ name }: { name: keyof typeof paths }) {
  return <svg className="game-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
