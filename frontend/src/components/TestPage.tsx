"use client";

import { useEffect, useRef, useState } from "react";
import {
  api,
  isCancelled,
  toApiError,
  type ApiError,
  type Capability,
  type ImageResult,
  type JudgeResult,
  type ScanRequest,
  type TextResult,
} from "@/lib/api";
import { hideModel } from "@/lib/blind";
import { PAGES } from "@/lib/capabilities";
import type { Picked } from "@/lib/file";
import { AccessCode } from "./AccessCode";
import { FilePicker } from "./FilePicker";

type Output =
  | { state: "empty" }
  | { state: "busy" }
  | { state: "failed"; error: ApiError }
  | { state: "text"; prompt: string; result: TextResult }
  | { state: "image"; result: ImageResult };

type Judging =
  | { state: "idle" | "code" | "busy" }
  | { state: "failed"; error: ApiError }
  | { state: "done"; result: JudgeResult };

interface Props {
  target: ScanRequest;
  displayName: string;
  capability: Capability;
  code: string;
  onCode: (code: string) => void;
  onToast: (message: string) => void;
  onOutcome: (outcome: "ok" | string) => void;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function TestPage(props: Props) {
  const { target, displayName, capability, code, onCode, onToast, onOutcome } = props;
  const page = PAGES[capability.id];
  const [prompt, setPrompt] = useState("");
  const [file, setFile] = useState<Picked | null>(null);
  const [output, setOutput] = useState<Output>({ state: "empty" });
  const [judging, setJudging] = useState<Judging>({ state: "idle" });
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  function begin(): AbortSignal {
    request.current?.abort();
    request.current = new AbortController();
    return request.current.signal;
  }

  async function run() {
    const text = prompt.trim();
    if (capability.id === "vision" && !file) return onToast("Add an image first");
    if (!text) return onToast("Type something first");
    const signal = begin();
    setOutput({ state: "busy" });
    setJudging({ state: "idle" });
    const body = { ...target, prompt: text };
    try {
      if (capability.id === "imagegen") {
        setOutput({ state: "image", result: await api.image(body, signal) });
      } else {
        const result = file
          ? await api.vision({ ...body, image_base64: file.base64, mime_type: file.type }, signal)
          : await api.text(body, signal);
        setOutput({ state: "text", prompt: text, result });
      }
      onOutcome("ok");
    } catch (error) {
      if (isCancelled(error)) return;
      const failure = toApiError(error);
      setOutput({ state: "failed", error: failure });
      onOutcome(failure.code);
    }
  }

  async function judge(withCode: string) {
    if (output.state !== "text") return;
    if (!withCode) return setJudging({ state: "code" });
    const signal = begin();
    setJudging({ state: "busy" });
    const names = [target.model, displayName];
    try {
      const result = await api.judge(
        {
          question: hideModel(output.prompt, names).slice(0, 20_000),
          answer: hideModel(output.result.text, names).slice(0, 40_000),
        },
        withCode,
        signal,
      );
      setJudging({ state: "done", result });
    } catch (error) {
      if (isCancelled(error)) return;
      const failure = toApiError(error);
      if (failure.code === "access_denied") {
        onCode("");
        setJudging({ state: "code" });
      } else setJudging({ state: "failed", error: failure });
    }
  }

  function clear() {
    request.current?.abort();
    setPrompt("");
    setFile(null);
    setOutput({ state: "empty" });
    setJudging({ state: "idle" });
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast("Copied");
    } catch {
      onToast("Copy is not available here");
    }
  }

  function download(result: ImageResult) {
    const link = document.createElement("a");
    link.href = `data:${result.mime_type};base64,${result.image_base64}`;
    link.download = `keyscope-image.${result.mime_type.split("/")[1]?.replace("jpeg", "jpg")}`;
    link.click();
  }

  const busy = output.state === "busy";
  const untried = capability.status === "not_verified";
  const hasResult = output.state === "text" || output.state === "image";
  return (
    <>
      {(untried || capability.id === "imagegen") && (
        <div className="note">
          <b>{untried ? "Before you try it" : "This can cost money"}</b>
          <p className="q">
            {untried && `${capability.reason} `}
            {capability.id === "imagegen"
              ? "Your provider may charge your key for each image."
              : "Your provider may charge your key for each try."}
          </p>
        </div>
      )}
      <div className="io">
        <section className="c pane r" aria-label="Input">
          <span className="m q">Input</span>
          {capability.id === "vision" && (
            <FilePicker file={file} onPick={setFile} onProblem={onToast} />
          )}
          <textarea
            className="in min-h-[140px] flex-1 resize-y"
            aria-label="Prompt"
            maxLength={20_000}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={page.hint}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <button className="b g" onClick={() => setPrompt(page.sample)}>
              Use a sample
            </button>
            <button className="b" disabled={busy} onClick={() => void run()}>
              {untried ? "Try it" : page.action}
            </button>
          </div>
        </section>
        <section className="c pane r" aria-label="Output">
          <div className="m q flex justify-between">
            <span>Output</span>
            <span>{hasResult && seconds(output.result.elapsed_ms)}</span>
          </div>
          <div
            className={`stage ${output.state === "text" ? "scroll" : ""}`}
            aria-live="polite"
            aria-busy={busy}
            {...(output.state === "text" && { tabIndex: 0, role: "group", "aria-label": "Answer" })}
          >
            {output.state === "empty" && <p className="q">Your result will show here.</p>}
            {busy && (
              <>
                <div className="spin" />
                <p className="q">Working</p>
                <button
                  className="t"
                  onClick={() => {
                    request.current?.abort();
                    setOutput({ state: "empty" });
                  }}
                >
                  Cancel
                </button>
              </>
            )}
            {output.state === "failed" && (
              <>
                <h2 className="text-[20px]">That did not work</h2>
                <p className="max-w-[380px]">{output.error.message}</p>
              </>
            )}
            {output.state === "text" && (
              <div className="answer r">
                {output.result.text}
                {output.result.truncated && (
                  <p className="m q mt-3">The answer was cut off because it reached the limit.</p>
                )}
              </div>
            )}
            {output.state === "image" && (
              <img
                className="r"
                src={`data:${output.result.mime_type};base64,${output.result.image_base64}`}
                alt="Image made by the model from your description"
              />
            )}
          </div>
          {(hasResult || output.state === "failed") && (
            <div className="flex flex-wrap justify-end gap-2">
              {output.state === "text" && (
                <button className="b g" onClick={() => void copy(output.result.text)}>
                  Copy
                </button>
              )}
              {output.state === "image" && (
                <button className="b g" onClick={() => download(output.result)}>
                  Download
                </button>
              )}
              <button className="b g" onClick={clear}>
                Clear
              </button>
              {output.state === "failed" && (
                <button className="b" onClick={() => void run()}>
                  Try again
                </button>
              )}
              {capability.id === "text" &&
                output.state === "text" &&
                (judging.state === "idle" ||
                  judging.state === "busy" ||
                  judging.state === "failed") && (
                  <button
                    className="b"
                    disabled={judging.state === "busy"}
                    onClick={() => void judge(code)}
                  >
                    {judging.state === "busy" ? "Judging" : "Analyze"}
                  </button>
                )}
            </div>
          )}
          {judging.state === "code" && (
            <AccessCode
              why="The judge runs on the owner's key. Ask the owner for the code."
              action="Unlock and analyze"
              onUnlocked={(entered) => {
                onCode(entered);
                void judge(entered);
              }}
            />
          )}
          <div aria-live="polite" className="empty:-mt-3.5">
            {judging.state === "failed" && <p className="alert">{judging.error.message}</p>}
            {judging.state === "done" && (
              <div className="r">
                <b>Blind score</b>
                {judging.result.scores.map((score) => (
                  <div key={score.name}>
                    <div className="mt-2 flex justify-between">
                      <span>{score.name}</span>
                      <span className="m">{score.value}/10</span>
                    </div>
                    <div className="bar" aria-hidden="true">
                      <i style={{ width: `${score.value * 10}%` }} />
                    </div>
                  </div>
                ))}
                {judging.result.comment && <p className="mt-3">{judging.result.comment}</p>}
                <p className="m q mt-2">An opinion from another model, not a fact.</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
