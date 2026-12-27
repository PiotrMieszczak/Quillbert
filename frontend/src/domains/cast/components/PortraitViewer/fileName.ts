const EXTENSION: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** "Madame Vespera Vale", image/png → "madame-vespera-vale.png". Letters of any language stay. */
export function portraitFileName(name: string, type: string) {
  const slug = name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  const extension = EXTENSION[type];
  return `${slug || "portrait"}${extension ? `.${extension}` : ""}`;
}
