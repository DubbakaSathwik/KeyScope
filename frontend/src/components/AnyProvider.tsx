"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, isCancelled, toApiError, type AnyResult, type ApiError } from "@/lib/api";
import {
  ExampleProblem,
  KEY_MARK,
  blanksOf,
  complete,
  messageOf,
  modelOf,
  takesModel,
  withModel,
  type Example,
} from "@/lib/curl";
import { readExample } from "@/lib/code";

const TITLE: Record<AnyResult["verdict"], string> = {
  works: "Key works",
  refused: "Key refused",
  no_quota: "No quota or credit left",
  unclear: "Cannot tell yet",
};

type Output =
  | { state: "empty" | "busy" }
  | { state: "failed"; error: ApiError; about: string }
  | { state: "done"; result: AnyResult; about: string };

interface Props {
  apiKey: string;
  model: string;
  curl: string;
  onCurl: (curl: string) => void;
  onModel: (model: string) => void;
  onToast: (message: string) => void;
}

function read(text: string): { example?: Example; problem?: string } {
  if (!text.trim()) return {};
  try {
    return { example: readExample(text) };
  } catch (error) {
    if (error instanceof ExampleProblem) return { problem: error.message };
    return { problem: "This example could not be read. Copy the whole example again." };
  }
}

/** Where the key will be sent, so a visitor can see it before pressing the button. */
function whereTo(example: Example): string {
  const header = Object.entries(example.headers).find(([, value]) => value.includes(KEY_MARK))?.[0];
  const place = header ? `the ${header} header` : "the address";
  const host = /^https?:\/\/([^/?]+)/i.exec(example.url)?.[1] ?? "";
  return `Sends to ${host}, with your key in ${example.url.includes(KEY_MARK) || header ? place : "the message"}.`;
}

/** Tests a key with any provider, from its own code example. */
export function AnyProvider({ apiKey, model, curl, onCurl, onModel, onToast }: Props) {
  const { example, problem } = useMemo(() => read(curl), [curl]);
  const [message, setMessage] = useState<string | null>(null);
  const [blanks, setBlanks] = useState<Record<string, string>>({});
  const [output, setOutput] = useState<Output>({ state: "empty" });
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  const names = example ? blanksOf(withModel(example, model)) : [];
  const shown = message ?? (example && messageOf(example)) ?? "";
  // An earlier result says nothing about a changed key, model or example.
  const about = JSON.stringify([apiKey, model, curl, blanks]);
  const busy = output.state === "busy";

  async function run() {
    if (!apiKey.trim()) return onToast("Add your key first");
    if (!curl.trim()) return onToast("Paste an example first");
    if (!example) return onToast("Fix the example first");
    const missing = names.find((name) => !blanks[name]?.trim());
    if (missing) return onToast(`Fill in ${missing} first`);
    const current = new AbortController();
    request.current = current;
    setOutput({ state: "busy" });
    try {
      const body = { api_key: apiKey.trim(), ...complete(example, { model, message, blanks }) };
      setOutput({ state: "done", result: await api.any(body, current.signal), about });
    } catch (error) {
      if (isCancelled(error)) setOutput({ state: "empty" });
      else setOutput({ state: "failed", error: toApiError(error), about });
    }
  }

  return (
    <>
      <label htmlFor="any-model">Model name</label>
      <input
        id="any-model"
        className="in"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={200}
        value={model}
        onChange={(event) => onModel(event.target.value)}
        placeholder={(example && modelOf(example)) || "Leave empty to use the example's model"}
      />
      {example && model.trim() && !takesModel(example) && (
        <p className="m q">This example has no place for a model name, so it is not used.</p>
      )}
      <label htmlFor="curl">Code example</label>
      <textarea
        id="curl"
        className="in min-h-[160px] resize-y font-mono text-[13px]"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={50_000}
        value={curl}
        onChange={(event) => {
          onCurl(event.target.value);
          setMessage(null);
        }}
        placeholder={"curl https://api.example.com/v1/chat/completions ..."}
        aria-describedby="curl-hint"
      />
      <p className="m q" id="curl-hint">
        {example
          ? whereTo(example)
          : "Copy a cURL, Shell, Python, TypeScript or JavaScript example from the provider. It is read here, never run."}
      </p>
      {problem && <p className="alert">{problem}</p>}
      {names.map((name) => (
        <label key={name} className="flex flex-col gap-3">
          {name}
          <input
            className="in"
            autoComplete="off"
            spellCheck={false}
            maxLength={500}
            value={blanks[name] ?? ""}
            onChange={(event) => setBlanks({ ...blanks, [name]: event.target.value })}
            placeholder="The example leaves this for you to fill in"
          />
        </label>
      ))}
      {example && messageOf(example) !== null && (
        <>
          <label htmlFor="any-message">Message</label>
          <textarea
            id="any-message"
            className="in min-h-[80px] resize-y"
            maxLength={20_000}
            value={shown}
            onChange={(event) => setMessage(event.target.value)}
          />
        </>
      )}
      <button className="b" disabled={busy} onClick={() => void run()}>
        {busy ? "Testing" : "Test key"}
      </button>
      {busy && (
        <button className="t" onClick={() => request.current?.abort()}>
          Cancel
        </button>
      )}
      <div aria-live="polite">
        {output.state === "failed" && output.about === about && (
          <div className="alert r">
            <b>The test did not finish</b>
            <p>{output.error.message}</p>
          </div>
        )}
        {output.state === "done" && output.about === about && <Result result={output.result} />}
      </div>
      <div className="note">
        <b>Before you test</b>
        <p className="q">
          This sends one real request, which can use quota or cost money. Your key goes only to the
          address shown above.
        </p>
      </div>
    </>
  );
}

function Result({ result }: { result: AnyResult }) {
  const { mime_type: type, media_base64: media } = result;
  const source = `data:${type};base64,${media}`;
  const reply = result.calls[0]?.reply;
  return (
    <section className="c r flex flex-col gap-3" aria-label="Test result">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[22px]">{TITLE[result.verdict]}</h2>
        <span className="m q">
          {result.status}, {(result.elapsed_ms / 1000).toFixed(1)} s
        </span>
      </div>
      <p className="q">{result.message}</p>
      {result.text && <div className="answer">{result.text}</div>}
      {media && type?.startsWith("image/") && (
        <img className="max-w-full rounded-2xl" src={source} alt="Image made by the model" />
      )}
      {media && type?.startsWith("audio/") && (
        <audio className="w-full" controls src={source} aria-label="Sound made by the model" />
      )}
      {result.links.map((link) => (
        <a
          key={link}
          className="wrap-anywhere"
          href={link}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open the file from the provider
        </a>
      ))}
      {reply && (
        <details>
          <summary>The provider&apos;s own reply</summary>
          <pre className="log mt-3" tabIndex={0} role="group" aria-label="Provider's reply">
            {reply}
          </pre>
        </details>
      )}
    </section>
  );
}
