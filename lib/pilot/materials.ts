import { concepts } from "./curriculum";
export const MAX_PDF_BYTES = 256 * 1024;
async function inflate(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  const reader = stream.getReader();
  let size = 0,
    text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 1024 * 1024) throw Error("Expanded PDF text limit exceeded");
      text += new TextDecoder("latin1").decode(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return text;
}
/** Limited text extraction only, never a rendering engine or a claim of PDF sanitization. */
export async function inspectPdf(name: string, base64: string) {
  if (!/\.pdf$/i.test(name) || name.length > 100 || /[\\/\x00-\x1f]/.test(name))
    throw Error("Choose a PDF filename without paths.");
  if (
    typeof base64 !== "string" ||
    base64.length > Math.ceil(MAX_PDF_BYTES / 3) * 4 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)
  )
    throw Error("PDF must be no larger than 256 KiB.");
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    throw Error("Invalid PDF encoding.");
  }
  if (
    binary.length > MAX_PDF_BYTES ||
    !binary.startsWith("%PDF-") ||
    !binary.slice(-1024).includes("%%EOF")
  )
    throw Error("Invalid or truncated PDF.");
  if (
    /\/(JavaScript|JS|OpenAction|AA|Launch|EmbeddedFile|RichMedia|XFA|Encrypt)\b/i.test(
      binary,
    ) ||
    /\/[A-Za-z]*#[0-9A-Fa-f]{2}/.test(binary)
  )
    throw Error(
      "Active, embedded, encrypted or obfuscated PDF features are not accepted. Export a plain lesson PDF.",
    );
  let text = "",
    partial = false;
  const extract = (content: string) => {
    const matches = content.matchAll(
      /\(((?:\\.|[^()\\]){1,4000})\)\s*(?:Tj|'|"|(?=[\s\d.\-]*\]))/g,
    );
    for (const m of matches)
      text +=
        " " +
        m[1]
          .replace(/\\([()\\])/g, "$1")
          .replace(/\\[nr]/g, " ")
          .replace(/\\[0-7]{1,3}/g, " ");
  };
  extract(binary);
  let streams = 0;
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(binary)) && streams++ < 12) {
    const end = binary.indexOf("endstream", re.lastIndex);
    if (end < 0) break;
    const header = binary.slice(Math.max(0, m.index - 250), m.index);
    if (header.includes("/FlateDecode")) {
      try {
        const data = binary.slice(re.lastIndex, end).replace(/[\r\n]+$/, "");
        extract(await inflate(Uint8Array.from(data, (c) => c.charCodeAt(0))));
      } catch {
        partial = true;
      }
    } else if (header.includes("/Filter")) partial = true;
    re.lastIndex = end + 9;
  }
  text = text.replace(/\s+/g, " ").trim().slice(0, 12000);
  const suggestedConcepts = concepts
    .filter((c) =>
      ({
        FACTOR_COEFFICIENTS: /coefficient|sum|product|factoring/i,
        FACTOR_SIGNS: /factor|sign|expand/i,
        ZERO_PRODUCT: /zero.product|factored equation/i,
        ROOT_SUBSTITUTION: /root|substitut|solution/i,
      })[c.id].test(text),
    )
    .map((c) => c.id);
  return {
    name,
    size: binary.length,
    base64,
    text,
    extractionStatus: text
      ? partial
        ? "partial"
        : "limited_text"
      : "manual_entry_required",
    suggestedConcepts,
    notice:
      "Extraction and keyword mappings are suggestions only; review the original PDF and enter objectives manually when incomplete. No external AI processing.",
  };
}
