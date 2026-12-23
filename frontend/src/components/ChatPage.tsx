"use client";

import { useEffect, useRef, useState } from "react";
import { api, isCancelled, toApiError, type ScanRequest } from "@/lib/api";
import { PAGES } from "@/lib/capabilities";
import { MAX_QUESTION, asText, toMessages, type Turn } from "@/lib/chat";

interface Props {
  target: ScanRequest;
  turns: Turn[];
  onTurns: (turns: Turn[]) => void;
  onToast: (message: string) => void;
}

/** A back-and-forth conversation. Every message goes out with the ones before it. */
export function ChatPage({ target, turns, onTurns, onToast }: Props) {
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState("");
  const [problem, setProblem] = useState("");
  const [dropped, setDropped] = useState(0);
  const request = useRef<AbortController>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [turns, waiting]);

  async function send() {
    const question = draft.trim();
    if (waiting) return;
    if (!question) return onToast("Type something first");
    const { messages, dropped: left } = toMessages(turns, question);
    const current = new AbortController();
    request.current = current;
    setDraft("");
    setProblem("");
    setDropped(left);
    setWaiting(question);
    try {
      const reply = await api.chat({ ...target, messages }, current.signal);
      const { text: answer, truncated, elapsed_ms: ms } = reply;
      onTurns([...turns, { question, answer, truncated, ms }]);
    } catch (error) {
      // Give the message back, so it can be changed or sent again.
      setDraft((now) => now || question);
      if (!isCancelled(error)) setProblem(toApiError(error).message);
    } finally {
      setWaiting("");
    }
  }

  function startAgain() {
    request.current?.abort();
    onTurns([]);
    setDraft("");
    setProblem("");
    setDropped(0);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(asText(turns));
      onToast("Copied");
    } catch {
      onToast("Copy is not available here");
    }
  }

  return (
    <section className="c pane chat r" aria-label="Conversation">
      <div
        ref={list}
        className="talk"
        role="log"
        aria-label="Messages"
        aria-busy={Boolean(waiting)}
        tabIndex={0}
      >
        {!turns.length && !waiting && (
          <p className="q m-auto">Say hello. The model remembers what you both said.</p>
        )}
        {dropped > 0 && (
          <p className="m q text-center">
            This conversation is long, so the model no longer sees the first {dropped}{" "}
            {dropped === 1 ? "exchange" : "exchanges"}.
          </p>
        )}
        {turns.map((turn, index) => (
          <div key={index} className="flex flex-col gap-3">
            <p className="said mine">
              <span className="sr-only">You: </span>
              {turn.question}
            </p>
            <div className="said">
              <span className="sr-only">Model: </span>
              {turn.answer}
              <p className="m q mt-2">
                {(turn.ms / 1000).toFixed(1)} s
                {turn.truncated && ". Cut off because it reached the limit."}
              </p>
            </div>
          </div>
        ))}
        {waiting && (
          <>
            <p className="said mine">
              <span className="sr-only">You: </span>
              {waiting}
            </p>
            <div className="said flex items-center gap-3">
              <span className="q">Thinking</span>
              <button className="t" onClick={() => request.current?.abort()}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
      {problem && (
        <p className="alert" role="alert">
          {problem}
        </p>
      )}
      <textarea
        className="in min-h-[80px] resize-y"
        aria-label="Message"
        maxLength={MAX_QUESTION}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void send();
        }}
        placeholder={PAGES.chat.hint}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {turns.length > 0 && (
          <>
            <button className="b g" onClick={() => void copy()}>
              Copy
            </button>
            <button className="b g" onClick={startAgain}>
              New chat
            </button>
          </>
        )}
        <button className="b" disabled={Boolean(waiting)} onClick={() => void send()}>
          {PAGES.chat.action}
        </button>
      </div>
    </section>
  );
}
