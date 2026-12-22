"use client";

import { useEffect, useRef, useState } from "react";
import { api, isCancelled, toApiError } from "@/lib/api";
import { AccessCode } from "./AccessCode";

const WRITTEN = [
  [
    "Which models are free?",
    "Free tiers change often. Check the pricing page of your provider before you choose.",
  ],
  [
    "Where do I find the name?",
    "Your provider lists model names in its documentation. Copy the name exactly.",
  ],
  ["What is a scan?", "Small checks that show which kinds of input and output a model accepts."],
] as const;

interface Props {
  code: string;
  onCode: (code: string) => void;
}

export function Helper({ code, onCode }: Props) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function ask(withCode: string) {
    const text = question.trim();
    if (!text) {
      setProblem("Type a question first.");
      return;
    }
    if (!withCode) {
      setAsking(true);
      return;
    }
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setAsking(false);
    setBusy(true);
    setProblem("");
    setAnswer("");
    try {
      setAnswer((await api.helper(text, withCode, current.signal)).answer);
    } catch (error) {
      if (isCancelled(error)) return;
      const failure = toApiError(error);
      if (failure.code === "access_denied") {
        onCode("");
        setAsking(true);
      } else setProblem(failure.message);
    }
    setBusy(false);
  }

  return (
    <aside className="c r flex flex-col gap-3 bg-faint" aria-label="Model helper">
      <h2 className="text-[22px]">Model helper</h2>
      <p className="q">Not sure which model to type?</p>
      <div className="flex flex-wrap gap-2">
        {WRITTEN.map(([label, reply]) => (
          <button
            key={label}
            className="b g"
            onClick={() => {
              request.current?.abort();
              setBusy(false);
              setProblem("");
              setAnswer(reply);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <label htmlFor="question">Or ask your own question</label>
      <div className="flex flex-wrap gap-2">
        <input
          id="question"
          className="in min-w-0 flex-[1_1_180px]"
          maxLength={500}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && !busy && void ask(code)}
          placeholder="Which Gemini models have a free tier?"
        />
        <button className="b" disabled={busy} onClick={() => void ask(code)}>
          {busy ? "Asking" : "Ask"}
        </button>
      </div>
      {asking && (
        <AccessCode
          why="Your own questions run on the owner's key. Ask the owner for the code."
          action="Unlock and ask"
          onUnlocked={(entered) => {
            onCode(entered);
            void ask(entered);
          }}
        />
      )}
      <div aria-live="polite" className="empty:-mt-3">
        {problem && <p className="alert">{problem}</p>}
        {answer && (
          <div className="c r">
            <p className="whitespace-pre-wrap">{answer}</p>
            <p className="m q mt-2">May be out of date. Check with your provider.</p>
          </div>
        )}
      </div>
    </aside>
  );
}
