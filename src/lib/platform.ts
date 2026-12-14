// Host capabilities (Claude artifact runtime). Every feature that uses them degrades cleanly when absent.

type SampleFn = ((input: unknown, opts?: Record<string, unknown>) => Promise<{ text: string; truncated?: boolean }>) & {
  json?: (input: unknown, opts?: Record<string, unknown>) => Promise<unknown>;
};
type Downloads = { save: (a: { filename: string; data: Blob | string }) => Promise<unknown> };

declare global {
  interface Window { claude?: { use: (n: string) => Promise<unknown> } }
}

function use<T>(name: string): Promise<T | null> {
  try {
    return window.claude?.use ? (window.claude.use(name) as Promise<T | null>).catch(() => null) : Promise.resolve(null);
  } catch {
    return Promise.resolve(null);
  }
}

let samplePromise: Promise<SampleFn | null> | null = null;
let downloadsPromise: Promise<Downloads | null> | null = null;
export const getSample = () => (samplePromise ??= use<SampleFn>("sample"));
export const getDownloads = () => (downloadsPromise ??= use<Downloads>("downloads"));

/**
 * Save a generated file. Uses the host's download capability when present; otherwise falls back to a
 * normal browser download (works when the app is self-hosted).
 */
export async function saveFile(filename: string, data: string, mime = "text/plain"): Promise<"saved" | "declined" | "fallback"> {
  const dl = await Promise.race([getDownloads(), new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
  if (dl) {
    try {
      await dl.save({ filename, data: new Blob([data], { type: mime }) });
      return "saved";
    } catch {
      return "declined";
    }
  }
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "fallback";
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows
    .map((r) => r.map((c) => {
      const v = c === null || c === undefined ? "N/A" : String(c);
      return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    }).join(","))
    .join("\n");
}
