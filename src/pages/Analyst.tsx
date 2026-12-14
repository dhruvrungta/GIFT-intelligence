import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Bookmark, Bot, Copy, Download, ExternalLink, FileUp, MessageSquare, Plus, Send, Square, Trash2, X } from "lucide-react";
import { ask, SUGGESTED, type Upload } from "../lib/analyst";
import { FUND_BY_ID } from "../lib/data";
import { fmtDate, safeUrl, host } from "../lib/format";
import { getSample, getSampleStatus, onSampleStatus, saveFile } from "../lib/platform";
import { actions, uid, useStore, type ChatCitation, type ChatMsg } from "../lib/store";
import { FundPicker } from "./Compare";
import { Callout, cx, Tabs, Tip, useToast } from "../components/ui";

/** Minimal safe renderer: paragraphs, "- " bullets, **bold**, and [D012]-style citation chips. No HTML injection. */
function Rich({ text, onCite, valid }: { text: string; onCite: (id: string) => void; valid: Set<string> }) {
  const inline = (s: string, k: string): ReactNode[] => {
    const parts = s.split(/(\*\*[^*]+\*\*|\[(?:D\d{3}|R\d+|U\d+)(?:\s*,\s*(?:D\d{3}|R\d+|U\d+))*\])/g);
    return parts.map((p, i) => {
      if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={k + i} className="text-fg font-semibold">{p.slice(2, -2)}</strong>;
      if (/^\[(D|R|U)/.test(p)) return (
        <Fragment key={k + i}>{p.slice(1, -1).split(/\s*,\s*/).map((id) => (
          <button key={id} onClick={() => onCite(id)} className={cx("mx-0.5 inline-flex items-center h-4 px-1 rounded text-[10px] font-mono align-[1px]", valid.has(id) ? "bg-accent/15 text-accent hover:bg-accent/25" : "bg-neg/15 text-neg line-through")}
            title={valid.has(id) ? "Show source" : "This id was not returned by any tool: treat the claim as unsupported"}>{id}</button>
        ))}</Fragment>
      );
      return <Fragment key={k + i}>{p}</Fragment>;
    });
  };
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed text-fg/90">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*[-•*]\s+/.test(l) || !l.trim())) {
          return <ul key={i} className="list-disc pl-5 flex flex-col gap-1">{lines.filter((l) => l.trim()).map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-•*]\s+/, ""), `${i}-${j}-`)}</li>)}</ul>;
        }
        if (/^#{1,4}\s/.test(b)) return <h4 key={i} className="font-semibold text-fg">{b.replace(/^#+\s/, "")}</h4>;
        return <p key={i}>{lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, `${i}-${j}-`)}</Fragment>)}</p>;
      })}
    </div>
  );
}

function AnalystStatus({ status, declined, onRetry }: { status: "checking" | "ready" | "absent"; declined: boolean; onRetry: () => void }) {
  if (declined) return <Callout tone="warn" title="Permission declined">The analyst runs on your own Claude account and needs your permission. Reload the page and accept the prompt when you ask your next question.</Callout>;
  if (status === "checking") return <Callout tone="info" title="Connecting to Claude">This can take up to a minute the first time. You can type your question now; it will be sent once the connection is ready.</Callout>;
  if (status === "ready") return <p className="text-xs text-mute">Connected. Your first question will ask permission to use your Claude account; accept it to get an answer.</p>;
  return (
    <Callout tone="warn" title="Analyst not available in this view">
      The analyst runs on the viewer's own Claude account, and this view does not give the page access to it. Claude allows that only for some signed-in viewers, such as the page's owner, and not through a public link, in a downloaded copy or in a locally run build. Every other screen works without it, and every fact it would cite is on the fund pages and in Sources.
      <div className="mt-2"><button className="btn btn-sm" onClick={onRetry}>Try again</button></div>
    </Callout>
  );
}

export default function Analyst() {
  const history = useStore((s) => s.analystHistory);
  const savedAnswers = useStore((s) => s.analystSaved);
  const toast = useToast();
  const [chatId, setChatId] = useState(uid());
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [selected, setSelected] = useState<string[]>(() => {
    const f = sessionStorage.getItem("gi:analyst-fund");
    sessionStorage.removeItem("gi:analyst-fund");
    return f ? [f] : [];
  });
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<"history" | "saved" | "context">("context");
  const [declined, setDeclined] = useState(false);
  const status = useSyncExternalStore(onSampleStatus, getSampleStatus);
  useEffect(() => { void getSample(); }, []);
  const abort = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs, streamText]);

  const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant" && !m.error);
  const cites: ChatCitation[] = lastAssistant?.citations?.filter((c) => lastAssistant.sources?.includes(c.id)) ?? [];

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const next: ChatMsg[] = [...msgs, { role: "user", content: question }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    setStreamText("");
    const ac = new AbortController();
    abort.current = ac;
    try {
      const r = await ask(next.filter((m) => !m.error), selected, uploads, setStreamText, ac.signal);
      const done: ChatMsg[] = [...next, { role: "assistant", content: r.text, sources: r.sources, citations: r.ledger, invalid: r.invalid }];
      setMsgs(done);
      actions.saveChat(chatId, question.slice(0, 80), done.map((m) => ({ ...m, citations: m.citations?.filter((c) => m.sources?.includes(c.id)) })));
      setFocus(null);
    } catch (e) {
      const err = e as { code?: string; message?: string };
      if (err.code === "not_granted") setDeclined(true);
      const msg = err.code === "unavailable" ? "Claude is not available in this view. The analyst works for some signed-in viewers on claude.ai, such as the page owner, but not through a public link. Every other screen works without it."
        : err.code === "not_granted" ? "Permission to use your Claude account was not given, so the analyst cannot answer. Reload the page and accept the prompt on your next question to try again."
        : err.code === "rate_limited" ? "Too many requests. Wait a minute and try again."
        : (err as { name?: string }).name === "AbortError" || ac.signal.aborted ? "Stopped."
        : `The request failed: ${err.message ?? "unknown error"}.`;
      setMsgs([...next, { role: "assistant", content: msg, error: true }]);
    } finally {
      setBusy(false);
      setStreamText("");
    }
  };

  const newChat = () => { abort.current?.abort(); setMsgs([]); setChatId(uid()); setFocus(null); };
  const onUpload = async (files: FileList | null) => {
    if (!files) return;
    for (const file of Array.from(files)) {
      if (!/\.(txt|md|csv|tsv|json)$/i.test(file.name) && !file.type.startsWith("text/")) { toast(`${file.name}: only text files (.txt, .md, .csv, .json) can be read here`, "warn"); continue; }
      if (file.size > 2_000_000) { toast(`${file.name} is larger than 2 MB`, "warn"); continue; }
      const text = await file.text();
      setUploads((u) => [...u, { id: `U${u.length + 1}`, name: file.name, text }]);
      toast(`${file.name} attached for this session`, "pos");
    }
    if (fileRef.current) fileRef.current.value = "";
  };
  const exportChat = async () => {
    const md = msgs.map((m) => `**${m.role === "user" ? "Question" : "Analyst"}:** ${m.content}${m.citations?.length ? `\n\nSources:\n${m.citations.filter((c) => m.sources?.includes(c.id)).map((c) => `- [${c.id}] ${c.title}${c.url ? ` ${c.url}` : ""} (retrieved ${c.retrieved ?? "n/a"}; page not recorded)`).join("\n")}` : ""}`).join("\n\n---\n\n");
    const r = await saveFile("gift-analyst-conversation.md", `# GIFT Intelligence analyst conversation\n\n${md}\n`, "text/markdown");
    toast(r === "declined" ? "Download cancelled" : "Conversation exported", r === "declined" ? "warn" : "pos");
  };


  return (
    <div className="h-full grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_340px]">
      {/* left */}
      <aside className="hidden lg:flex flex-col border-r border-line bg-bg2/40 min-h-0">
        <div className="p-3 border-b border-line"><button className="btn w-full" onClick={newChat}><Plus size={14} />New conversation</button></div>
        <Tabs className="px-1" value={leftTab} onChange={setLeftTab} tabs={[{ id: "context", label: "Context" }, { id: "history", label: "History" }, { id: "saved", label: "Saved" }]} />
        <div className="flex-1 overflow-auto p-3">
          {leftTab === "context" && (
            <div className="flex flex-col gap-4">
              <div>
                <div className="flex items-center justify-between mb-2"><span className="label">Selected funds</span><FundPicker exclude={selected} onPick={(id) => setSelected((s) => [...s, id])} label="Add" /></div>
                {selected.length === 0 && <p className="text-xs text-mute">Optional. Pin funds so the analyst starts from them.</p>}
                <div className="flex flex-col gap-1">
                  {selected.map((id) => (
                    <div key={id} className="flex items-center gap-1 text-sm rounded-md border border-line px-2 h-8">
                      <span className="truncate flex-1">{FUND_BY_ID[id]?.name}</span>
                      <button className="text-faint hover:text-fg" aria-label="Remove" onClick={() => setSelected((s) => s.filter((x) => x !== id))}><X size={12} /></button>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-2"><span className="label">Uploads</span>
                  <button className="btn btn-sm" onClick={() => fileRef.current?.click()}><FileUp size={12} />Upload</button>
                  <input ref={fileRef} type="file" multiple accept=".txt,.md,.csv,.tsv,.json,text/*" className="hidden" onChange={(e) => onUpload(e.target.files)} />
                </div>
                {uploads.length === 0 && <p className="text-xs text-mute">Text files only. Kept in this browser tab; cited as [U1], [U2].</p>}
                {uploads.map((u) => (
                  <div key={u.id} className="flex items-center gap-1 text-sm rounded-md border border-line px-2 h-8 mb-1">
                    <span className="num text-2xs text-accent">{u.id}</span><span className="truncate flex-1">{u.name}</span>
                    <button className="text-faint hover:text-fg" aria-label="Remove" onClick={() => setUploads((x) => x.filter((y) => y.id !== u.id))}><X size={12} /></button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {leftTab === "history" && (
            <div className="flex flex-col gap-1">
              {history.length === 0 && <p className="text-xs text-mute">Conversations are saved in this browser.</p>}
              {history.map((h) => (
                <div key={h.id} className={cx("group flex items-start gap-1 rounded-md px-2 py-1.5 hover:bg-hover", h.id === chatId && "bg-hover")}>
                  <button className="flex-1 text-left min-w-0" onClick={() => { setChatId(h.id); setMsgs(h.messages); setFocus(null); }}>
                    <div className="text-sm truncate flex items-center gap-1.5"><MessageSquare size={12} className="text-faint shrink-0" />{h.title}</div>
                    <div className="text-2xs text-faint">{new Date(h.at).toLocaleString()}</div>
                  </button>
                  <button className="opacity-0 group-hover:opacity-100 text-faint hover:text-neg" aria-label="Delete conversation" onClick={() => actions.deleteChat(h.id)}><Trash2 size={12} /></button>
                </div>
              ))}
            </div>
          )}
          {leftTab === "saved" && (
            <div className="flex flex-col gap-2">
              {savedAnswers.length === 0 && <p className="text-xs text-mute">Bookmark an answer to keep it here.</p>}
              {savedAnswers.map((a) => (
                <div key={a.id} className="rounded-md border border-line p-2">
                  <p className="text-xs text-mute line-clamp-4">{a.text}</p>
                  <div className="flex items-center justify-between mt-1"><span className="text-2xs text-faint">{a.sources.length} sources · {new Date(a.at).toLocaleDateString()}</span>
                    <button className="text-faint hover:text-neg" aria-label="Delete saved answer" onClick={() => actions.deleteAnswer(a.id)}><Trash2 size={12} /></button></div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* centre */}
      <section className="flex flex-col min-h-0 min-w-0">
        <div className="flex items-center justify-between gap-2 px-4 h-12 border-b border-line">
          <div className="flex items-center gap-2 min-w-0"><Bot size={16} className="text-accent" /><h1 className="text-sm font-semibold truncate">AI Research Analyst</h1><span className="text-2xs text-faint hidden sm:inline">Answers from the dataset only, with citations</span></div>
          <div className="flex items-center gap-1">
            <button className="btn btn-sm lg:hidden" onClick={newChat}><Plus size={12} />New</button>
            <button className="btn btn-sm" disabled={!msgs.length} onClick={exportChat}><Download size={12} />Export</button>
          </div>
        </div>
        <div className="flex-1 overflow-auto px-4 py-5">
          <div className="max-w-3xl mx-auto flex flex-col gap-5">
            {msgs.length === 0 && (
              <div className="pt-6">
                <h2 className="text-lg font-semibold">Ask about GIFT IFSC funds</h2>
                <p className="text-sm text-mute mt-1">The analyst looks up the research dataset through tools and cites a source for every fact. If something is not public, it says so.</p>
                <div className="mt-3"><AnalystStatus status={status} declined={declined} onRetry={() => void getSample()} /></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-5">
                  {SUGGESTED.map((s) => <button key={s} className="text-left rounded-lg border border-line bg-card px-3 py-2.5 text-sm hover:border-faint hover:bg-hover" onClick={() => send(s)}>{s}</button>)}
                </div>
              </div>
            )}
            {msgs.map((m, i) => m.role === "user" ? (
              <div key={i} className="self-end max-w-[85%] rounded-lg bg-accent/15 border border-accent/25 px-3 py-2 text-sm">{m.content}</div>
            ) : (
              <div key={i} className="flex gap-3">
                <div className="w-7 h-7 rounded-full bg-hover flex items-center justify-center shrink-0"><Bot size={14} className={m.error ? "text-warn" : "text-accent"} /></div>
                <div className="min-w-0 flex-1">
                  {m.error ? <p className="text-sm text-warn">{m.content}</p> : <Rich text={m.content} onCite={setFocus} valid={new Set(m.sources ?? [])} />}
                  {!m.error && (
                    <div className="flex flex-wrap items-center gap-1 mt-2">
                      <span className="text-2xs text-faint mr-1">{m.sources?.length ?? 0} sources</span>
                      {m.invalid?.length ? <Tip content="The answer cited ids that no tool returned. They are struck through and should be ignored."><span className="chip text-neg border-neg/30">{m.invalid.length} unsupported citation{m.invalid.length > 1 ? "s" : ""}</span></Tip> : null}
                      <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(m.content).then(() => toast("Copied", "pos"), () => toast("Clipboard unavailable", "warn"))}><Copy size={12} />Copy</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => { actions.saveAnswer(m.content, m.sources ?? []); toast("Answer saved", "pos"); }}><Bookmark size={12} />Save</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex gap-3">
                <div className="w-7 h-7 rounded-full bg-hover flex items-center justify-center shrink-0"><Bot size={14} className="text-accent animate-pulse" /></div>
                <div className="min-w-0 flex-1 text-sm text-mute whitespace-pre-wrap">{streamText || "Looking up the dataset…"}</div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>
        <div className="border-t border-line p-3">
          <form className="max-w-3xl mx-auto flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={1}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
              placeholder={selected.length ? `Ask about ${selected.map((s) => FUND_BY_ID[s]?.name).join(", ")}…` : "Ask a question about GIFT funds, fees, eligibility or tax…"}
              className="input h-auto min-h-[40px] max-h-40 py-2.5 resize-none" aria-label="Question" />
            {busy ? <button type="button" className="btn h-10" onClick={() => abort.current?.abort()}><Square size={13} />Stop</button>
              : <button type="submit" className="btn btn-primary h-10" disabled={!input.trim()}><Send size={14} />Ask</button>}
          </form>
          <p className="max-w-3xl mx-auto text-2xs text-faint mt-1.5">Enter to send, Shift+Enter for a new line. The analyst can be wrong; check cited sources before relying on an answer.</p>
        </div>
      </section>

      {/* right */}
      <aside className="hidden xl:flex flex-col border-l border-line min-h-0">
        <div className="h-12 px-4 flex items-center border-b border-line"><h2 className="panel-t">Sources</h2><span className="ml-2 text-2xs text-faint">for the latest answer</span></div>
        <div className="flex-1 overflow-auto p-3 flex flex-col gap-2">
          {!cites.length && <p className="text-xs text-mute">Citations appear here with the excerpt the analyst used, the document date and a link. Page numbers were not recorded during research.</p>}
          {cites.map((c) => {
            const u = safeUrl(c.url);
            return (
              <div key={c.id} className={cx("rounded-md border p-2.5 transition-colors", focus === c.id ? "border-accent bg-accent/5" : "border-line")} ref={(el) => { if (el && focus === c.id) el.scrollIntoView({ block: "nearest" }); }}>
                <div className="flex items-center gap-2"><span className="num text-2xs text-accent">{c.id}</span><span className="text-2xs text-faint">{c.type}</span><span className={cx("ml-auto text-2xs", c.verification === "verified" ? "text-pos" : "text-warn")}>{c.verification}</span></div>
                <div className="text-sm mt-1">{c.title}</div>
                <div className="text-2xs text-faint mt-0.5">Published {c.date ? fmtDate(c.date) : "not recorded"} · retrieved {c.retrieved ? fmtDate(c.retrieved) : "n/a"} · page {c.page.toLowerCase()}</div>
                {c.excerpts.length > 0 && (
                  <div className="mt-2 flex flex-col gap-1">
                    {c.excerpts.slice(0, 3).map((x, i) => <blockquote key={i} className="border-l-2 border-line pl-2 text-xs text-mute">{x}</blockquote>)}
                  </div>
                )}
                {u && <a href={u} target="_blank" rel="noreferrer noopener" className="mt-2 inline-flex items-center gap-1 text-xs link"><ExternalLink size={11} />{host(u)}</a>}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
