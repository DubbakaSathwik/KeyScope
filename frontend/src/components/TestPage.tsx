"use client";

import { useEffect, useRef, useState } from "react";
import {
  api,
  isCancelled,
  toApiError,
  type ApiError,
  type AudioResult,
  type Capability,
  type ImageResult,
  type JudgeResult,
  type ScanRequest,
  type TextResult,
  type Voice,
} from "@/lib/api";
import { hideModel } from "@/lib/blind";
import { pageFor } from "@/lib/capabilities";
import type { AudioType, ImageType, Picked } from "@/lib/file";
import { AccessCode } from "./AccessCode";
import { FilePicker } from "./FilePicker";

type Output =
  | { state: "empty" }
  | { state: "busy" }
  | { state: "failed"; error: ApiError }
  | { state: "text"; prompt: string; result: TextResult }
  | { state: "image"; result: ImageResult }
  | { state: "audio"; result: AudioResult };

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

const VOICES: Voice[] = ["Kore", "Puck", "Zephyr", "Charon", "Fenrir", "Leda", "Orus", "Aoede"];

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function TestPage(props: Props) {
  const { target, displayName, capability, code, onCode, onToast, onOutcome } = props;
  const page = pageFor(capability);
  const speaks = capability.mode === "speak";
  const needs =
    capability.id === "vision" ? "image" : capability.id === "audio" && !speaks ? "audio" : null;
  const [prompt, setPrompt] = useState("");
  const [voice, setVoice] = useState<Voice>("Kore");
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
    if (needs && !file)
      return onToast(needs === "image" ? "Add an image first" : "Add a recording first");
    if (!text) return onToast("Type something first");
    const signal = begin();
    setOutput({ state: "busy" });
    setJudging({ state: "idle" });
    const body = { ...target, prompt: text };
    try {
      if (capability.id === "imagegen") {
        setOutput({ state: "image", result: await api.image(body, signal) });
      } else if (speaks) {
        setOutput({ state: "audio", result: await api.speech({ ...body, voice }, signal) });
      } else {
        const result = await ask(body, signal);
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

  function ask(body: ScanRequest & { prompt: string }, signal: AbortSignal) {
    if (!file) return api.text(body, signal);
    const { base64, type } = file;
    return needs === "audio"
      ? api.listen({ ...body, audio_base64: base64, mime_type: type as AudioType }, signal)
      : api.vision({ ...body, image_base64: base64, mime_type: type as ImageType }, signal);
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

  function download(name: string, type: ImageType | AudioType, base64: string) {
    const link = document.createElement("a");
    const ending = type.split("/")[1]?.replace("jpeg", "jpg").replace("mpeg", "mp3");
    link.href = `data:${type};base64,${base64}`;
    link.download = `${name}.${ending}`;
    link.click();
  }

  const busy = output.state === "busy";
  const untried = capability.status === "not_verified";
  const hasResult = ["text", "image", "audio"].includes(output.state);
  const makes = capability.id === "imagegen" ? "image" : speaks ? "recording" : "";
  return (
    <>
      {(untried || makes) && (
        <div className="note">
          <b>{untried ? "Before you try it" : "This can cost money"}</b>
          <p className="q">
            {untried && `${capability.reason} `}
            Your provider may charge your key for each {makes || "try"}.
          </p>
        </div>
      )}
      <div className="io">
        <section className="c pane r" aria-label="Input">
          <span className="m q">Input</span>
          {needs && <FilePicker kind={needs} file={file} onPick={setFile} onProblem={onToast} />}
          <textarea
            className="in min-h-[140px] flex-1 resize-y"
            aria-label="Prompt"
            maxLength={speaks ? 1_000 : 20_000}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={page.hint}
          />
          {speaks && (
            <label className="flex items-center gap-3">
              Voice
              <select
                className="in"
                value={voice}
                onChange={(event) => setVoice(event.target.value as Voice)}
              >
                {VOICES.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          )}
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
            <span>{"result" in output && seconds(output.result.elapsed_ms)}</span>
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
            {output.state === "audio" && (
              <audio
                className="r w-full"
                controls
                aria-label="Speech made by the model"
                src={`data:${output.result.mime_type};base64,${output.result.audio_base64}`}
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
                <button
                  className="b g"
                  onClick={() =>
                    download("keyscope-image", output.result.mime_type, output.result.image_base64)
                  }
                >
                  Download
                </button>
              )}
              {output.state === "audio" && (
                <button
                  className="b g"
                  onClick={() =>
                    download("keyscope-speech", output.result.mime_type, output.result.audio_base64)
                  }
                >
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
