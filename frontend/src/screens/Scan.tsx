"use client";

import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Icons";

/** The server sends one reply at the end, so the bar shows time passing, not exact progress. */
export function Scan({ onCancel }: { onCancel: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 0.25), 250);
    return () => clearInterval(timer);
  }, []);
  const slow = seconds >= 12;
  return (
    <main className="mid r items-center pt-[140px] text-center">
      <LogoMark size={72} animated />
      <h1 className="text-[1.5em] leading-normal" tabIndex={-1}>
        Scanning your model
      </h1>
      <p className="q" role="status">
        {slow
          ? "Still waiting for your provider. Some models are slow to start."
          : "Checking the key and sending a few small checks."}
      </p>
      <p className="q">
        A scan finds what the model accepts and returns, so only useful pages open.
      </p>
      <div className="bar w-full" aria-hidden="true">
        <i style={{ width: `${Math.round(95 * (1 - Math.exp(-seconds / 5)))}%` }} />
      </div>
      <button className="t" onClick={onCancel}>
        Cancel
      </button>
    </main>
  );
}
