"use client";

import { useState } from "react";
import { IMAGE_TYPES, readPicture, type Picked } from "@/lib/file";
import { IconFile, IconUpload } from "./Icons";

interface Props {
  file: Picked | null;
  onPick: (file: Picked | null) => void;
  onProblem: (message: string) => void;
}

export function FilePicker({ file, onPick, onProblem }: Props) {
  const [over, setOver] = useState(false);

  async function take(chosen: File | undefined) {
    if (!chosen) return;
    const result = await readPicture(chosen);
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
      <b>Drop an image here</b>
      <span className="q">or click to browse</span>
      <span className="m q">PNG, JPG or WEBP, up to 4 MB</span>
      <input
        type="file"
        aria-label="Choose an image"
        accept={IMAGE_TYPES.join(",")}
        onChange={(event) => {
          void take(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </label>
  );
}
