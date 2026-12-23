"use client";

import { useState } from "react";
import { FILE_TEXT, accepts, readFile, type FileKind, type Picked } from "@/lib/file";
import { IconFile, IconUpload } from "./Icons";

interface Props {
  kind: FileKind;
  file: Picked | null;
  onPick: (file: Picked | null) => void;
  onProblem: (message: string) => void;
}

export function FilePicker({ kind, file, onPick, onProblem }: Props) {
  const [over, setOver] = useState(false);

  async function take(chosen: File | undefined) {
    if (!chosen) return;
    const result = await readFile(chosen, kind);
    if (typeof result === "string") onProblem(result);
    else onPick(result);
  }

  if (file)
    return (
      <div className="chip r">
        <span className="ico">
          <IconFile />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block overflow-hidden text-ellipsis whitespace-nowrap">{file.name}</b>
          <span className="m q">{file.size}, ready</span>
        </span>
        <button className="b g" onClick={() => onPick(null)}>
          Remove
        </button>
      </div>
    );

  return (
    <label
      className={`pick ${over ? "over" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        void take(event.dataTransfer.files[0]);
      }}
    >
      <span className="ico">
        <IconUpload />
      </span>
      <b>{FILE_TEXT[kind].drop}</b>
      <span className="q">or click to browse</span>
      <span className="m q">{FILE_TEXT[kind].kinds}, up to 4 MB</span>
      <input
        type="file"
        aria-label={FILE_TEXT[kind].label}
        accept={accepts(kind)}
        onChange={(event) => {
          void take(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </label>
  );
}
