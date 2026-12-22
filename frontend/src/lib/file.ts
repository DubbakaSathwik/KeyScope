export const MAX_IMAGE = 4 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export interface Picked {
  name: string;
  size: string;
  type: ImageType;
  base64: string;
}

export const sizeText = (bytes: number) =>
  bytes > 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Returns the picture, or a message that says why it cannot be used. */
export async function readPicture(file: File): Promise<Picked | string> {
  const type = IMAGE_TYPES.find((known) => known === file.type);
  if (!type) return "Use a PNG, JPG or WEBP image";
  if (file.size > MAX_IMAGE) return "Images can be up to 4 MB";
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
