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
/** The host can take up to a minute to answer for a viewer who is not the owner, so wait that long before giving up. */
export const SAMPLE_WAIT_MS = 75000;
export type SampleStatus = "checking" | "ready" | "absent";
let sampleStatus: SampleStatus = "checking";
const sampleListeners = new Set<() => void>();
export const getSampleStatus = () => sampleStatus;
export const onSampleStatus = (fn: () => void) => { sampleListeners.add(fn); return () => { sampleListeners.delete(fn); }; };
const setSampleStatus = (v: SampleStatus) => { sampleStatus = v; sampleListeners.forEach((f) => f()); };
export const getSample = () => {
  if (!samplePromise) {
    setSampleStatus("checking");
    samplePromise = Promise.race([use<SampleFn>("sample"), new Promise<null>((r) => setTimeout(() => r(null), SAMPLE_WAIT_MS))]).then((v) => {
      setSampleStatus(v ? "ready" : "absent");
      if (!v) samplePromise = null; // allow a later retry instead of caching the miss
      return v;
    });
  }
  return samplePromise;
};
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
