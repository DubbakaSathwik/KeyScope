"use client";

import { useId, useState } from "react";
import { api, toApiError } from "@/lib/api";

interface Props {
  why: string;
  action: string;
  onUnlocked: (code: string) => void;
}

/** Asks for the shared code. The server checks it; it is kept in memory only. */
export function AccessCode({ why, action, onUnlocked }: Props) {
  const id = useId();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit() {
    if (busy) return;
    const entered = code.trim();
    if (!entered) {
      setProblem("Enter the access code.");
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await api.access(entered);
      onUnlocked(entered);
    } catch (error) {
      setProblem(toApiError(error).message);
      setBusy(false);
    }
  }

  return (
    <div className="c r flex flex-col gap-3">
      <label htmlFor={id}>
        <b>Access code</b>
      </label>
      <p className="q" id={`${id}-why`}>
        {why}
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          className="in min-w-0 flex-[1_1_180px]"
          type="password"
          autoComplete="off"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && void submit()}
          aria-describedby={`${id}-why`}
          aria-invalid={Boolean(problem)}
        />
        <button className="b" onClick={() => void submit()} disabled={busy}>
          {busy ? "Checking" : action}
        </button>
      </div>
      {problem && <p role="alert">{problem}</p>}
    </div>
  );
}
