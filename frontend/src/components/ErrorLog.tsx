"use client";

import { useId, useState } from "react";
import { isFailure, logText, type LogEntry } from "@/lib/log";

interface Props {
  log: LogEntry[];
  onClear: () => void;
  onToast: (message: string) => void;
}

/** The "Error" button and, once opened, everything that was sent, answered and timed. */
export function ErrorLog({ log, onClear, onToast }: Props) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const failures = log.filter(isFailure).length;

  async function copy() {
    try {
      await navigator.clipboard.writeText(logText(log));
      onToast("Copied");
    } catch {
      onToast("Copy is not available here");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <button
          className={failures ? "b" : "b g"}
          aria-expanded={open}
          aria-controls={open ? panel : undefined}
          onClick={() => setOpen(!open)}
        >
          Error{failures > 0 && ` (${failures})`}
        </button>
        {open && log.length > 0 && (
          <>
            <button className="b g" onClick={() => void copy()}>
              Copy log
            </button>
            <button className="b g" onClick={onClear}>
              Clear log
            </button>
          </>
        )}
      </div>
      {open && (
        <div id={panel} className="r flex flex-col gap-2">
          <pre className="log" tabIndex={0} role="group" aria-label="Error details">
            {log.length ? logText(log) : "Nothing has run yet."}
          </pre>
          <p className="m q">
            Newest first. Your key is hidden, and long text is shortened. Prompts are shown, so
            check before you share this.
          </p>
        </div>
      )}
    </div>
  );
}
