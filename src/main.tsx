import type { Run } from "./replace";
import { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  FilePenLine,
  FileUp,
  ArrowRight,
  LockKeyhole,
  Check,
  Type,
  CalendarDays,
  Undo2,
  Redo2,
  Download,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Trash2,
  Move,
  Eye,
  PenLine,
  Copy,
  ShieldCheck,
  MousePointer2,
} from "lucide-react";
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
} from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  sample,
  measure,
  validFile,
  exportPDF,
  constrain,
  type Mark,
} from "./pdf.ts";
import "./style.css";
GlobalWorkerOptions.workerSrc = worker;
const load = (data: Uint8Array) =>
  getDocument({ data: data.slice(), useWasm: false }).promise;
type Doc = { bytes: Uint8Array; name: string; view: PDFDocumentProxy };
const logo = (
  <strong>
    <FilePenLine />
    Fill Without Printing
  </strong>
);
function App() {
  const [doc, set] = useState<Doc>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    file = useRef<HTMLInputElement>(null);
  async function open(f?: File) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      if (f) validFile(f.size, 1);
      const bytes = f ? new Uint8Array(await f.arrayBuffer()) : await sample();
      const view = await load(bytes);
      validFile(bytes.length, view.numPages);
      set({ bytes, view, name: f?.name || "Studio membership.pdf" });
    } catch (e: any) {
      fail(
        e.name === "PasswordException"
          ? "This PDF is locked. Choose an unlocked copy."
          : e.message.startsWith("Choose")
            ? e.message
            : "Could not read this PDF. Try a different, unlocked PDF.",
      );
    } finally {
      wait(false);
    }
  }
  if (doc)
    return (
      <Editor
        doc={doc}
        close={() => {
          doc.view.destroy();
          set(undefined);
        }}
      />
    );
  return (
    <div
      className="home"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files.length) open(e.dataTransfer.files[0]);
      }}
    >
      <header>
        {logo}
        <small>
          <LockKeyhole /> On-device editing
        </small>
      </header>
      <main>
        <section>
          <label className="tag">PDF FORM EDITOR</label>
          <h1>
            Fill the form.
            <br />
            <em>Skip the printer.</em>
          </h1>
          <p>
            Edit existing PDF text, fill empty lines and check the finished
            pages before saving a copy. Your file stays in this browser.
          </p>
          <input
            hidden
            type="file"
            ref={file}
            accept="application/pdf,.pdf"
            onChange={(e) => {
              if (e.target.files?.[0]) open(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <div className="actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() => file.current?.click()}
            >
              <FileUp />
              {busy ? "Opening…" : "Choose PDF"}
            </button>
            <button disabled={busy} onClick={() => open()}>
              Try sample form <ArrowRight />
            </button>
          </div>
          <small>Or drop a PDF here · Up to 25 MB and 100 pages</small>
          {error && <p role="alert">{error}</p>}
        </section>
        <div className="art" aria-hidden="true">
          <div className="back" />
          <div className="paper">
            <b>✳ &nbsp; NORTHSIDE STUDIO</b>
            <h2>Membership form</h2>
            <small>Full name</small>
            <div className="ink">
              <span>
                Mira Patel
                <MousePointer2 />
              </span>
            </div>
            <small>City</small>
            <div className="ink">Pune</div>
            <div className="checks">
              <i>
                <Check />
              </i>{" "}
              Individual <i /> Family
            </div>
            <hr />
            <hr />
          </div>
          <div className="stamp">
            <Check /> Ready to save
          </div>
        </div>
      </main>
      <footer>
        <span>
          <ShieldCheck /> No uploads or accounts
        </span>
        <span>
          <PenLine /> Works on scanned forms
        </span>
        <span>
          <Copy /> Keeps the original intact
        </span>
      </footer>
    </div>
  );
}
function Editor({ doc, close }: { doc: Doc; close: () => void }) {
  const [review, preview] = useState<Doc>(),
    [page, go] = useState(1),
    [zoom, scale] = useState(1),
    [dims, dim] = useState({ w: 0, h: 0 }),
    [width, resize] = useState(0);
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [mode, tool] = useState("Text"),
    [size, font] = useState(14),
    [color, ink] = useState("#163d99");
  const [past, back] = useState<Mark[][]>([[]]),
    [future, forward] = useState<Mark[][]>([]),
    [id, select] = useState(0);
  const [working, setWorking] = useState(doc),
    [runs, setRuns] = useState<Run[] | null>(null);
  const [picked, pick] = useState<Run>(),
    [draft, type] = useState(""),
    [alternate, substitute] = useState(false);
  const replacing = mode === "Edit existing text";
  const marks = past[past.length - 1],
    active = marks.find((m) => m.id === id),
    viewer = review || working;
  const box = useRef<HTMLDivElement>(null),
    sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ m: Mark; x: number; y: number } | null>(null);
  const ratio = dims.w ? (Math.min(width - 32, 790) * zoom) / dims.w : 1;
  const done = marks.filter((m) => m.object !== undefined || m.text.trim());
  const edits = (list: Mark[]) => list.filter((m) => m.object !== undefined);
  async function update(list: Mark[], inspect: number, render: boolean) {
    wait(true);
    fail("");
    try {
      const pageView = (await doc.view.getPage(page)).getViewport({ scale: 1 });
      const changes = edits(list);
      const { rewrite } = await import("./replace");
      const { bytes, runs: found } = await rewrite(doc.bytes, changes, inspect);
      if (render) {
        const view = changes.length ? await load(bytes) : doc.view;
        setWorking({ ...doc, bytes, view });
        if (working.view !== doc.view) working.view.destroy();
      }
      setRuns(
        found.map((r) => ({
          ...r,
          box: pageView.convertToViewportRectangle(r.box),
        })),
      );
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : "Unable to edit this page.");
      return false;
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    setRuns(null);
    pick(undefined);
    if (replacing && !review) void update(marks, page, false);
  }, [replacing, page, !!review]);
  async function apply() {
    if (!picked) return;
    const next = done.filter(
      (m) => !(m.page === page && m.object === picked.index),
    );
    next.push({
      object: picked.index,
      text: draft.trim() ? draft : "",
      fallback: alternate,
      page,
      id: Date.now(),
      x: 0,
      y: 0,
      color: "",
      size: 0,
    });
    if (await update(next, page, true)) {
      push(next);
      pick(undefined);
    }
  }

  function push(next: Mark[], merge = false) {
    back([...past.slice(-100, merge ? -1 : undefined), next]);
    forward([]);
    fail("");
  }
  async function step(redo: boolean) {
    const next = redo ? future[0] : past[past.length - 2];
    if (next && JSON.stringify(edits(next)) !== JSON.stringify(edits(marks))) {
      if (!(await update(next, replacing ? page : 0, true))) return;
    }
    pick(undefined);

    if (redo && future.length) {
      back([...past, future[0]]);
      forward(future.slice(1));
    }
    if (!redo && past.length > 1) {
      forward([marks, ...future]);
      back(past.slice(0, -1));
    }
    select(0);
  }
  function change(m: Mark, merge = false) {
    push(
      marks.map((a) =>
        a.id === m.id ? constrain(m, dims.w, dims.h, measure(m)) : a,
      ),
      merge,
    );
  }
  function place(x: number, y: number, copy?: Mark) {
    const text =
      copy?.text ??
      (mode === "Tick"
        ? "✓"
        : mode === "Date"
          ? new Date().toLocaleDateString("en-GB")
          : "");
    const m = { page, x, y, text, id: Date.now(), size, color };
    if (!copy && mode === "Tick") m.x -= measure(m) / 2 - 2;
    push([
      ...done,
      constrain(
        m,
        dims.w,
        dims.h,
        measure({ ...m, text: text || "Type here" }),
      ),
    ]);
    select(m.id);
  }
  useEffect(() => {
    const ro = new ResizeObserver(() => resize(box.current!.clientWidth));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let live = true,
      stop = () => {};
    dim({ w: 0, h: 0 });
    select(0);
    fail("");
    if (viewer === doc || review) box.current!.scrollTo(0, 0);
    const target = sheet.current!;
    target.replaceChildren();
    viewer.view
      .getPage(page)
      .then(async (p) => {
        if (!live) return;
        const v = p.getViewport({ scale: 1 }),
          canvas = document.createElement("canvas");
        const vp = p.getViewport({
          scale: Math.min(3, 2800 / Math.max(v.width, v.height)),
        });
        canvas.width = vp.width;
        canvas.height = vp.height;
        const task = p.render({ canvas, viewport: vp });
        stop = () => task.cancel();
        await task.promise;
        if (live) {
          target.replaceChildren(canvas);
          dim({ w: v.width, h: v.height });
        }
      })
      .catch(() => {
        if (live) fail("Cannot render this page. Try a standard flat PDF.");
      });
    return () => {
      live = false;
      stop();
    };
  }, [page, viewer]);
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    if (done.length) window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [done.length]);
  async function generate() {
    wait(true);
    fail("");
    try {
      const added = done.filter((m) => m.object === undefined);
      const bytes = added.length
        ? await exportPDF(working.bytes, working.view, added)
        : working.bytes;
      const view = await load(bytes);
      preview({
        bytes,
        name: doc.name.replace(/\.pdf$/i, "") + "-filled.pdf",
        view,
      });
    } catch (e: any) {
      fail(
        e.message.startsWith("An answer")
          ? e.message
          : "Could not export. Try a flat, unlocked PDF without digital signatures.",
      );
    } finally {
      wait(false);
    }
  }
  function download() {
    if (!review) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([review.bytes.slice()], { type: "application/pdf" }),
    );
    a.download = review.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  return (
    <div className="editor" inert={busy}>
      <header>
        <button
          onClick={() => {
            if (
              !done.length ||
              confirm("Close this file? Unsaved edits will be lost.")
            ) {
              review?.view.destroy();
              if (working.view !== doc.view) working.view.destroy();
              close();
            }
          }}
        >
          <ChevronLeft />
          Close
        </button>
        <b title={doc.name}>{doc.name}</b>
        {review ? (
          <>
            <button
              onClick={() => {
                review.view.destroy();
                preview(undefined);
              }}
            >
              <PenLine />
              Edit
            </button>
            <button className="primary" onClick={download}>
              <Download />
              Download PDF
            </button>
          </>
        ) : (
          <button
            disabled={!done.length || !!picked}
            className="primary"
            onClick={generate}
          >
            <Eye />
            {busy ? "Preparing…" : "Review PDF"}
          </button>
        )}
      </header>
      {!review && (
        <nav>
          {["Text", "Edit existing text", "Tick", "Date"].map((s, i) => (
            <button
              key={s}
              aria-pressed={mode === s}
              onClick={() => {
                tool(s);
                fail("");
                pick(undefined);
                select(0);
              }}
            >
              {[<Type />, <FilePenLine />, <Check />, <CalendarDays />][i]}
              {s}
            </button>
          ))}
          {!replacing && (
            <>
              <select
                aria-label="Font size"
                value={size}
                onChange={(e) => {
                  font(+e.target.value);
                  if (active) change({ ...active, size: +e.target.value });
                }}
              >
                {[8, 10, 12, 14, 16, 18, 20, 24, 28, 32].map((n) => (
                  <option value={n} key={n}>
                    {n} pt
                  </option>
                ))}
              </select>
              <button
                title="Switch ink color"
                aria-label="Switch ink color"
                onClick={() => {
                  let c = color === "#163d99" ? "#171717" : "#163d99";
                  ink(c);
                  if (active) change({ ...active, color: c });
                }}
              >
                <i style={{ background: color }} />
              </button>
            </>
          )}
          <button
            aria-label="Undo"
            disabled={past.length < 2}
            onClick={() => step(false)}
          >
            <Undo2 />
          </button>
          <button
            aria-label="Redo"
            disabled={!future.length}
            onClick={() => step(true)}
          >
            <Redo2 />
          </button>
          {active && (
            <>
              <button
                aria-label="Duplicate"
                onClick={() =>
                  place(active.x, active.y + active.size * 1.6, active)
                }
              >
                <Copy />
              </button>
              <button
                aria-label="Delete"
                onClick={() => push(marks.filter((m) => m.id !== id))}
              >
                <Trash2 />
              </button>
            </>
          )}
        </nav>
      )}
      {picked && !review && (
        <form
          className="revision"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <label>
            {picked.font.replace(/^[A-Z]{6}\+/, "")} · {+picked.size.toFixed(1)}{" "}
            pt
            <input
              key={picked.index}
              autoFocus
              aria-label="Replacement text"
              maxLength={2000}
              value={draft}
              onFocus={(e) => e.target.select()}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  pick(undefined);
                  fail("");
                }
              }}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={alternate}
              onChange={(e) => substitute(e.target.checked)}
            />
            Use similar font
          </label>
          <button
            type="button"
            onClick={() => {
              pick(undefined);
              fail("");
            }}
          >
            Cancel
          </button>
          <button
            className="primary"
            disabled={!alternate && draft === picked.text}
          >
            {draft.trim() ? "Apply" : "Remove text"}
          </button>
        </form>
      )}
      <div className="hint" role="status">
        {busy
          ? "Processing PDF…"
          : error ||
            (review
              ? "Generated copy · Check each page before downloading."
              : replacing
                ? picked
                  ? "Enter to apply · Esc to cancel. Check the result if your font needs a substitute."
                  : !runs
                    ? "Finding editable text…"
                    : runs.length
                      ? "Select highlighted text to change it. The editor tries the original font first."
                      : "No editable text found here. Scans and outlined letters need the Text tool to add new writing."
                : active
                  ? "Drag the handle to move. Type to edit. Enter to finish."
                  : "Tap the page to add " +
                    (mode === "Text"
                      ? "text"
                      : mode === "Tick"
                        ? "a tick"
                        : "today’s date") +
                    ". Edits last until you close this tab.")}
      </div>
      <div className="desk" ref={box}>
        {!dims.w && !error && <p>Rendering page…</p>}
        <div
          className="sheet"
          style={{
            width: dims.w * ratio,
            height: dims.h * ratio,
            cursor: review || replacing ? "default" : "crosshair",
          }}
          onClick={(e) => {
            if (review || replacing || !dims.w) return;
            const r = e.currentTarget.getBoundingClientRect();
            place(
              (e.clientX - r.left) / ratio - 2,
              (e.clientY - r.top) / ratio - size * 0.7,
            );
          }}
        >
          <div ref={sheet} />
          {!review &&
            replacing &&
            dims.w > 0 &&
            runs?.map((r) => {
              const [x, y, a, b] = r.box;
              return (
                <button
                  key={r.index}
                  className="target"
                  aria-label={"Edit " + r.text}
                  title={r.text + " · " + r.font}
                  aria-pressed={picked?.index === r.index}
                  style={{
                    left: Math.min(a, x) * ratio,
                    top: Math.min(y, b) * ratio,
                    width: Math.abs(a - x) * ratio,
                    height: Math.abs(b - y) * ratio,
                  }}
                  onClick={() => {
                    pick(r);
                    type(r.text);
                    substitute(false);
                    fail("");
                  }}
                />
              );
            })}
          {!review &&
            dims.w > 0 &&
            marks
              .filter(
                (m) =>
                  m.object === undefined &&
                  m.page === page &&
                  (m.text || m.id === id),
              )
              .map((m) => (
                <div
                  key={m.id}
                  className={"entry " + (id === m.id ? "on" : "")}
                  style={{
                    pointerEvents: replacing ? "none" : "auto",
                    left: m.x * ratio,
                    top: m.y * ratio,
                    fontSize: m.size * ratio,
                    color: m.color,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    autoFocus={id === m.id && !m.text}
                    readOnly={replacing}
                    aria-label="Form answer"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={240}
                    style={{
                      width:
                        measure({ ...m, text: m.text || "Type here" }) * ratio,
                      paddingLeft: 2 * ratio,
                    }}
                    placeholder="Type here"
                    value={m.text}
                    onFocus={() => {
                      select(m.id);
                      font(m.size);
                      ink(m.color);
                    }}
                    onChange={(e) => change({ ...m, text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === "Escape") {
                        e.currentTarget.blur();
                        select(0);
                      }
                    }}
                  />
                  {id === m.id && (
                    <button
                      aria-label="Move answer"
                      style={{
                        top: m.y * ratio < 31 ? "100%" : -30,
                        left: m.x * ratio < 32 ? 0 : -28,
                      }}
                      onKeyDown={(e) => {
                        if (e.key.startsWith("Arrow")) {
                          e.preventDefault();
                          change({
                            ...m,
                            x:
                              m.x +
                              Number(e.key === "ArrowRight") -
                              Number(e.key === "ArrowLeft"),
                            y:
                              m.y +
                              Number(e.key === "ArrowDown") -
                              Number(e.key === "ArrowUp"),
                          });
                        }
                      }}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        drag.current = { m, x: e.clientX, y: e.clientY };
                      }}
                      onPointerMove={(e) => {
                        const d = drag.current;
                        if (
                          d &&
                          d.m.id === m.id &&
                          e.currentTarget.hasPointerCapture(e.pointerId)
                        )
                          change(
                            {
                              ...m,
                              x: d.m.x + (e.clientX - d.x) / ratio,
                              y: d.m.y + (e.clientY - d.y) / ratio,
                            },
                            d.m !== m,
                          );
                      }}
                      onLostPointerCapture={() => (drag.current = null)}
                    >
                      <Move />
                    </button>
                  )}
                </div>
              ))}
        </div>
      </div>
      <nav>
        <button
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => go(page - 1)}
        >
          <ChevronLeft />
        </button>
        Page {page} / {doc.view.numPages}
        <button
          aria-label="Next page"
          disabled={page >= doc.view.numPages}
          onClick={() => go(page + 1)}
        >
          <ChevronRight />
        </button>
        <button
          aria-label="Zoom out"
          disabled={zoom <= 0.75}
          onClick={() => scale(zoom - 0.25)}
        >
          <Minus />
        </button>
        <button title="Fit width" onClick={() => scale(1)}>
          {zoom * 100}%
        </button>
        <button
          aria-label="Zoom in"
          disabled={zoom >= 3}
          onClick={() => scale(zoom + 0.25)}
        >
          <Plus />
        </button>
      </nav>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
