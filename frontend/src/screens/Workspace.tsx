"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Brand } from "@/components/Brand";
import { ChatPage } from "@/components/ChatPage";
import { LogoMark } from "@/components/Icons";
import { TestPage } from "@/components/TestPage";
import type { ScanRequest, ScanResult } from "@/lib/api";
import type { Turn } from "@/lib/chat";
import { MENU_TEXT, PAGES, isOpen, pageFor, type PageId } from "@/lib/capabilities";

interface Props {
  scan: ScanResult;
  target: ScanRequest;
  page: PageId;
  code: string;
  errorLog: ReactNode;
  onCode: (code: string) => void;
  onOpen: (page: PageId) => void;
  onOutcome: (page: PageId, outcome: string) => void;
  onToast: (message: string) => void;
  onHome: () => void;
  onRescan: () => void;
  onChangeKey: () => void;
  onClear: () => void;
}

const TABS = [
  ["Text", "text"],
  ["Chat", "chat"],
  ["Image", "vision"],
  ["Create", "imagegen"],
] as const;

export function Workspace(props: Props) {
  const { scan, target, page, code, onOpen, onRescan, onChangeKey, onClear } = props;
  const [more, setMore] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]); // Kept while other pages are open.
  const moreButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const capability = scan.capabilities.find((item) => item.id === page);

  useEffect(() => {
    if (!more) return;
    sheet.current?.querySelector("button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMore(false);
      moreButton.current?.focus();
    };
    const onPress = (event: PointerEvent) => {
      const place = event.target as Node;
      if (!sheet.current?.contains(place) && !moreButton.current?.contains(place)) setMore(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress);
    };
  }, [more]);

  if (!capability) return null;

  const open = (id: PageId) => {
    setMore(false);
    onOpen(id);
  };
  const menu = scan.capabilities.map((item) => (
    <button
      key={item.id}
      className={`nav ${item.id === page ? "on" : isOpen(item.status) ? "" : "q"}`}
      aria-current={item.id === page ? "page" : undefined}
      onClick={() => open(item.id)}
    >
      <span>{PAGES[item.id].name}</span>
      <span className="m">{MENU_TEXT[item.status]}</span>
    </button>
  ));

  return (
    <>
      <div className="shell">
        <nav className="side" aria-label="Test pages">
          <Brand onHome={props.onHome} />
          <div className="h-4" />
          {menu}
          <button className="b g mt-auto" onClick={onRescan}>
            Re-scan model
          </button>
          <button className="t" onClick={onChangeKey}>
            Change key
          </button>
          <button className="t" onClick={onClear}>
            Clear session
          </button>
        </nav>
        <main className="main">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-[32px]" tabIndex={-1}>
              {PAGES[page].name}
            </h1>
            <span className="m c max-w-full px-3.5 py-2 wrap-anywhere">{scan.model}</span>
          </header>
          <p className="q -mt-2 max-w-[720px]">{pageFor(capability).about}</p>
          {capability.status !== "coming_later" && props.errorLog}
          {isOpen(capability.status) && page === "chat" ? (
            <ChatPage target={target} turns={turns} onTurns={setTurns} onToast={props.onToast} />
          ) : isOpen(capability.status) ? (
            <TestPage
              key={page}
              target={target}
              displayName={scan.display_name}
              capability={capability}
              code={code}
              onCode={props.onCode}
              onToast={props.onToast}
              onOutcome={(outcome) => props.onOutcome(page, outcome)}
            />
          ) : (
            <div className="stage r">
              <LogoMark size={56} />
              {capability.status === "coming_later" ? (
                <>
                  <h2>Coming later</h2>
                  <p className="q max-w-[380px]">
                    Keyscope does not test this yet, so nothing is known about this model here.
                  </p>
                </>
              ) : (
                <>
                  <h2>This page is locked</h2>
                  <p className="q">{capability.reason}</p>
                  <p className="q max-w-[380px]">
                    Try another model, or re-scan after changing your plan.
                  </p>
                  <button className="b" onClick={onChangeKey}>
                    Try another model
                  </button>
                </>
              )}
            </div>
          )}
        </main>
      </div>
      {more && (
        <nav className="sheet r" id="more-sheet" aria-label="All pages" ref={sheet}>
          {menu}
          <button className="nav" onClick={onRescan}>
            Re-scan model
          </button>
          <button className="nav" onClick={onChangeKey}>
            Change key
          </button>
          <button className="nav" onClick={onClear}>
            Clear session
          </button>
        </nav>
      )}
      <nav className="tabs" aria-label="Quick pages">
        {TABS.map(([label, id]) => (
          <button
            key={id}
            className={!more && page === id ? "on" : ""}
            aria-current={page === id ? "page" : undefined}
            onClick={() => open(id)}
          >
            {label}
          </button>
        ))}
        <button
          ref={moreButton}
          className={more ? "on" : ""}
          aria-expanded={more}
          aria-controls={more ? "more-sheet" : undefined}
          onClick={() => setMore(!more)}
        >
          More
        </button>
      </nav>
    </>
  );
}
