import type { components } from "./api-types";

type Schemas = components["schemas"];
export type ImageType = Schemas["VisionRequest"]["mime_type"];
export type AudioType = Schemas["ListenRequest"]["mime_type"];
export type FileKind = "image" | "audio";

const MAX_FILE = 4 * 1024 * 1024;

/* Browsers name audio types differently, so files are known by their ending.
   The server checks what is really inside. */
const TYPES: Record<FileKind, Record<string, ImageType | AudioType>> = {
  image: { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" },
  audio: {
    mp3: "audio/mpeg",
    wav: "audio/wav",
    m4a: "audio/mp4",
    ogg: "audio/ogg",
    flac: "audio/flac",
  },
};

export const FILE_TEXT: Record<
  FileKind,
  { drop: string; kinds: string; label: string; wrong: string }
> = {
  image: {
    drop: "Drop an image here",
    kinds: "PNG, JPG or WEBP",
    label: "Choose an image",
    wrong: "Use a PNG, JPG or WEBP image",
  },
  audio: {
    drop: "Drop a recording here",
    kinds: "MP3, WAV, M4A, OGG or FLAC",
    label: "Choose a recording",
    wrong: "Use an MP3, WAV, M4A, OGG or FLAC recording",
  },
};

export const accepts = (kind: FileKind) =>
  Object.keys(TYPES[kind])
    .map((ending) => `.${ending}`)
    .join(",");

export interface Picked {
  name: string;
  size: string;
  type: ImageType | AudioType;
  base64: string;
}

export const sizeText = (bytes: number) =>
  bytes > 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Returns the file, or a message that says why it cannot be used. */
export async function readFile(file: File, kind: FileKind): Promise<Picked | string> {
  const type = TYPES[kind][file.name.split(".").at(-1)?.toLowerCase() ?? ""];
  if (!type) return FILE_TEXT[kind].wrong;
  if (file.size > MAX_FILE) return "Files can be up to 4 MB";
  const url = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
  const base64 = url?.split(",")[1];
  if (!base64) return "That file could not be read";
  return { name: file.name, size: sizeText(file.size), type, base64 };
}
