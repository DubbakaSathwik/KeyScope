/** Remove the exact model name, so the judge does not learn which model wrote the answer. */
export function hideModel(text: string, names: string[]): string {
  const wanted = names
    .flatMap((name) => [name, name.split("/").at(-1) ?? ""])
    .map((name) => name.trim())
    .filter((name) => name.length > 2)
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return wanted.length ? text.replace(new RegExp(wanted.join("|"), "gi"), "[model]") : text;
}
