import type { ReactNode } from "react";
import { LogoMark } from "./Icons";

export function Brand({ onHome }: { onHome: () => void }) {
  return (
    <button className="brand d" onClick={onHome} aria-label="Keyscope home">
      <LogoMark size={30} />
      <span>Keyscope</span>
    </button>
  );
}

export function TopBar({ onHome, children }: { onHome: () => void; children?: ReactNode }) {
  return (
    <header className="top">
      <Brand onHome={onHome} />
      {children}
    </header>
  );
}
