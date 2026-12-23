"use client";

import { useEffect, useRef, useState } from "react";
import {
  api,
  isCancelled,
  toApiError,
  type ApiError,
  type ModelItem,
  type ProviderName,
} from "@/lib/api";

const GROUPS: [ModelItem["kind"], string][] = [
  ["text", "Text and chat"],
  ["speech", "Speech"],
  ["image", "Images"],
  ["other", "Other, mostly not testable here"],
];

type List =
  | { state: "idle" | "busy" }
  | { state: "failed"; error: ApiError }
  | { state: "ready"; models: ModelItem[] };

interface Props {
  apiKey: string;
  provider: ProviderName | "";
  model: string;
  onPick: (model: string) => void;
}

/** Asks the provider for its model names. Runs none of them. */
export function ModelList({ apiKey, provider, model, onPick }: Props) {
  const [list, setList] = useState<List>({ state: "idle" });
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function load() {
    if (!provider) return;
    const current = new AbortController();
    request.current = current;
    setList({ state: "busy" });
    try {
      const body = { provider, api_key: apiKey.trim() };
      setList({ state: "ready", models: (await api.models(body, current.signal)).models });
    } catch (error) {
      if (!isCancelled(error)) setList({ state: "failed", error: toApiError(error) });
    }
  }

  if (list.state === "ready" && list.models.length)
    return (
      <>
        <label htmlFor="models">Your models</label>
        <select
          id="models"
          className="in"
          value={list.models.some((item) => item.id === model) ? model : ""}
          onChange={(event) => event.target.value && onPick(event.target.value)}
        >
          <option value="">Choose from {list.models.length} models</option>
          {GROUPS.map(([kind, label]) => {
            const found = list.models.filter((item) => item.kind === kind);
            return (
              found.length > 0 && (
                <optgroup key={kind} label={label}>
                  {found.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.id}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
        </select>
        <p className="m q">
          {provider === "nvidia"
            ? "NVIDIA leaves its image models out of this list."
            : "To chat, choose one under Text and chat."}
        </p>
      </>
    );
  return (
    <>
      <button
        className="b g"
        disabled={!apiKey.trim() || !provider || list.state === "busy"}
        onClick={() => void load()}
      >
        {list.state === "busy" ? "Loading models" : "Show my models"}
      </button>
      {list.state === "failed" && (
        <p className="alert" role="alert">
          {list.error.message}
        </p>
      )}
      {list.state === "ready" && <p className="alert">The provider listed no models.</p>}
    </>
  );
}
