"use client";

import { useState, type ReactNode } from "react";
import { TopBar } from "@/components/Brand";
import { Helper } from "@/components/Helper";
import { AnyProvider } from "@/components/AnyProvider";
import { ModelList } from "@/components/ModelList";
import type { ApiError, ProviderName } from "@/lib/api";
import { PROVIDER_LABEL, detectProvider } from "@/lib/provider";

export interface Entry {
  apiKey: string;
  model: string;
  /** Set when the visitor chooses by hand. Otherwise the key decides. */
  provider: ProviderName | "any" | "";
  /** The cURL example, for the "any" provider. */
  curl: string;
}

interface Props {
  entry: Entry;
  problem: ApiError | null;
  errorLog: ReactNode;
  code: string;
  onToast: (message: string) => void;
  onChange: (change: Partial<Entry>) => void;
  onCode: (code: string) => void;
  onScan: () => void;
  onHome: () => void;
  onClear: () => void;
}

export function Setup(props: Props) {
  const { entry, problem, errorLog, code, onChange, onCode, onScan, onHome, onClear } = props;
  const { onToast } = props;
  const [show, setShow] = useState(false);
  const detected = detectProvider(entry.apiKey);
  const provider = entry.provider || detected || "";
  const scanOnEnter = (event: React.KeyboardEvent) => {
    if (event.key === "Enter" && provider !== "any") onScan();
  };
  return (
    <>
      <TopBar onHome={onHome}>
        <button className="t" onClick={onClear}>
          Clear session
        </button>
      </TopBar>
      <main className="split">
        <div className="r flex flex-col gap-3">
          <h1 tabIndex={-1}>Scan a model.</h1>
          <p className="q">Your key is never saved. Refreshing this page clears it.</p>
          {problem && (
            <div className="alert" role="alert">
              <b>The scan did not finish</b>
              <p>{problem.message}</p>
            </div>
          )}
          {errorLog}
          <label htmlFor="key">API key</label>
          <div className="flex gap-2">
            <input
              id="key"
              className="in"
              type={show ? "text" : "password"}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={512}
              value={entry.apiKey}
              onChange={(event) => onChange({ apiKey: event.target.value })}
              onKeyDown={scanOnEnter}
              placeholder="Paste your key"
              aria-invalid={problem?.code === "invalid_key"}
            />
            <button className="b g" onClick={() => setShow(!show)} aria-pressed={show}>
              {show ? "Hide" : "Show"}
            </button>
          </div>
          <label htmlFor="provider">Provider</label>
          <select
            id="provider"
            className="in"
            value={provider}
            onChange={(event) => onChange({ provider: event.target.value as Entry["provider"] })}
            aria-describedby="provider-hint"
          >
            <option value="">Choose a provider</option>
            {Object.entries(PROVIDER_LABEL).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
            <option value="any">Any provider (paste a cURL example)</option>
          </select>
          <p className="m q" id="provider-hint">
            {detected && provider === detected
              ? "Recognised from your key."
              : provider === "any"
                ? "Paste an example from your provider below."
                : "For keys from anywhere else, choose Any provider."}
          </p>
          {provider === "any" ? (
            <AnyProvider
              apiKey={entry.apiKey}
              model={entry.model}
              curl={entry.curl}
              onCurl={(curl) => onChange({ curl })}
              onModel={(model) => onChange({ model })}
              onToast={onToast}
            />
          ) : (
            <>
              <label htmlFor="model">Model name</label>
              <input
                id="model"
                className="in"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={128}
                value={entry.model}
                onChange={(event) => onChange({ model: event.target.value })}
                onKeyDown={scanOnEnter}
                placeholder={provider === "nvidia" ? "maker/model-name" : "Type the model name"}
                aria-invalid={problem?.code === "model_not_found"}
              />
              <ModelList
                key={`${provider} ${entry.apiKey}`}
                apiKey={entry.apiKey}
                provider={provider}
                model={entry.model}
                onPick={(model) => onChange({ model })}
              />
              <button className="b" onClick={onScan}>
                Scan model
              </button>
              <div className="note">
                <b>Before you scan</b>
                <p className="q">
                  Choose a model from your list, or type its name exactly. A scan sends a few small
                  checks and never makes images, speech or video.
                </p>
              </div>
            </>
          )}
        </div>
        <Helper code={code} onCode={onCode} />
      </main>
    </>
  );
}
