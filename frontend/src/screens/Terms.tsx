"use client";

import { useState } from "react";
import { TopBar } from "@/components/Brand";

const TERMS = [
  "You test your own keys at your own risk.",
  "Every call passes through our server to your provider. Keys, prompts and answers are not saved or logged.",
  "Provider charges on your key are yours.",
  "Only test keys that you own or have permission to use.",
  "If you use the judge or helper, the text you send goes to a model hosted by NVIDIA.",
  "Judge scores are guidance, not a guarantee.",
];

export function Terms({ onHome, onAccept }: { onHome: () => void; onAccept: () => void }) {
  const [agreed, setAgreed] = useState(false);
  return (
    <>
      <TopBar onHome={onHome} />
      <main className="mid r">
        <h1 tabIndex={-1}>Before you begin.</h1>
        <p className="q">A short, plain summary of what you agree to. Please read it once.</p>
        <div className="c flex flex-col gap-2.5">
          {TERMS.map((term) => (
            <p key={term}>{term}</p>
          ))}
        </div>
        <label className="flex min-h-11 items-center gap-2.5">
          <input
            type="checkbox"
            className="size-[18px] accent-ink"
            checked={agreed}
            onChange={() => setAgreed(!agreed)}
          />
          I understand and accept.
        </label>
        <button className="b" disabled={!agreed} onClick={onAccept}>
          Continue
        </button>
      </main>
    </>
  );
}
