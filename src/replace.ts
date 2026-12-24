import { init } from "@embedpdf/pdfium";
import url from "@embedpdf/pdfium/pdfium.wasm?url";
import type { Mark } from "./pdf";
export type Run = {
  index: number;
  text: string;
  font: string;
  box: number[];
  size: number;
};
let engine: ReturnType<typeof boot> | undefined;
async function boot() {
  const pdf = await init({
    wasmBinary: await (await fetch(url)).arrayBuffer(),
  });
  pdf.PDFiumExt_Init();
  return pdf;
}
function similar(name: string) {
  const base = /cour|mono/i.test(name)
    ? "Courier"
    : /times|serif|georgia|garamond|playfair|baskerville|cambria/i.test(name) &&
        !/sans/i.test(name)
      ? "Times"
      : "Helvetica";
  const bold = /bold|heavy|black/i.test(name),
    italic = /italic|oblique/i.test(name);
  return (
    base +
    (bold || italic
      ? "-" +
        (bold ? "Bold" : "") +
        (italic ? (base === "Times" ? "Italic" : "Oblique") : "")
      : base === "Times"
        ? "-Roman"
        : "")
  );
}
export async function rewrite(
  data: Uint8Array,
  edits: Mark[],
  inspect: number,
) {
  const p = await (engine ??= boot()),
    mem = p.pdfium as typeof p.pdfium & {
      HEAPU8: Uint8Array;
      HEAPF32: Float32Array;
      HEAPU32: Uint32Array;
    },
    { malloc, free } = mem.wasmExports;
  const src = malloc(data.length),
    buf = malloc(65536);
  mem.HEAPU8.set(data, src);
  const doc = p.FPDF_LoadMemDocument(src, data.length, "");
  const runs: Run[] = [];
  const read = (obj: number, tp: number) => {
    const n = p.FPDFTextObj_GetText(obj, tp, buf, 65536);
    return n > 2 && n <= 65536 ? mem.UTF16ToString(buf, n) : "";
  };
  function bounds(obj: number) {
    if (!p.FPDFPageObj_GetBounds(obj, buf, buf + 4, buf + 8, buf + 12))
      return [0, 0, 0, 0];
    return [...mem.HEAPF32.slice(buf / 4, buf / 4 + 4)];
  }
  function set(obj: number, text: string, tp: number) {
    mem.stringToUTF16(text, buf, 65536);
    return p.FPDFText_SetText(obj, buf);
  }
  try {
    if (!doc) throw Error("Cannot open this document for text editing.");
    const pages = new Set(edits.map((e) => e.page));
    if (inspect) pages.add(inspect);
    for (const pageNo of pages) {
      const page = p.FPDF_LoadPage(doc, pageNo - 1);
      if (!page) throw Error("Page unavailable.");
      const tp = p.FPDFText_LoadPage(page);
      try {
        const items: Run[] = [];
        for (let i = 0; i < p.FPDFPage_CountObjects(page); i++) {
          const o = p.FPDFPage_GetObject(page, i);
          if (
            p.FPDFPageObj_GetType(o) !== 1 ||
            p.FPDFTextObj_GetTextRenderMode(o) !== 0
          )
            continue;
          const text = read(o, tp).trimEnd();
          if (!text.trim() || text.length > 2000 || /[\r\n]/.test(text))
            continue;
          const f = p.FPDFTextObj_GetFont(o);
          const n = p.FPDFFont_GetBaseFontName(f, buf, 65536);
          const font =
            n > 1 && n <= 65536 ? mem.UTF8ToString(buf) : "Original font";
          if (!p.FPDFTextObj_GetFontSize(o, buf)) continue;
          const size = mem.HEAPF32[buf / 4];
          const box = bounds(o);
          if (box[2] > box[0] && box[3] > box[1])
            items.push({ index: i, text, font, box, size });
        }
        const changes = edits
          .filter((m) => m.page === pageNo)
          .sort((a, b) => b.object! - a.object!);
        for (const change of changes) {
          const item = items.find((r) => r.index === change.object);
          if (!item) throw Error("Cannot locate the original text.");
          const original = p.FPDFPage_GetObject(page, item.index);
          let o = original;
          if (!change.text) {
            if (!p.FPDFPage_RemoveObject(page, o))
              throw Error("Could not remove this text.");
            p.FPDFPageObj_Destroy(o);
            item.text = "";
            continue;
          }
          function matches(obj: number, value: string) {
            const fresh = p.FPDFText_LoadPage(page);
            try {
              return read(obj, fresh).trim() === value.trim();
            } finally {
              p.FPDFText_ClosePage(fresh);
            }
          }
          // A subset font can still map a character to Unicode while painting no ink.
          // Check the glyph bounds before trusting the text extraction round trip.
          const missing = [...new Set(change.text)].some((char) => {
            if (/\s/.test(char) || item.text.includes(char)) return false;
            if (!set(o, char, tp)) return true;
            const [l, b, r, t] = bounds(o);
            return r <= l || t <= b;
          });
          if (
            change.fallback ||
            missing ||
            !set(o, change.text, tp) ||
            !matches(o, change.text)
          ) {
            const face = similar(item.font);
            const replacement = p.FPDFPageObj_NewTextObj(doc, face, item.size);
            if (!replacement) throw Error("No compatible font found.");
            try {
              if (
                !p.FPDFPageObj_GetMatrix(original, buf) ||
                !p.FPDFPageObj_SetMatrix(replacement, buf) ||
                !p.FPDFPageObj_GetFillColor(
                  original,
                  buf,
                  buf + 4,
                  buf + 8,
                  buf + 12,
                ) ||
                !p.FPDFPageObj_SetFillColor(
                  replacement,
                  mem.HEAPU32[buf / 4],
                  mem.HEAPU32[buf / 4 + 1],
                  mem.HEAPU32[buf / 4 + 2],
                  mem.HEAPU32[buf / 4 + 3],
                ) ||
                !set(replacement, change.text, tp)
              )
                throw Error(
                  "This font cannot display those characters. Try different wording.",
                );
              if (!p.FPDFPage_RemoveObject(page, original))
                throw Error("Cannot replace this text.");
              p.FPDFPageObj_Destroy(original);
            } catch (e) {
              p.FPDFPageObj_Destroy(replacement);
              throw e;
            }
            p.FPDFPage_InsertObject(page, replacement);
            o = replacement;
            if (!matches(o, change.text))
              throw Error("Unsupported characters in replacement.");
            item.font = face + " (substitute)";
          }
          const [l, b, r, t] = item.box;
          const next = bounds(o);
          // Keep the baseline anchored. Leave space up to the next text run or crop edge.
          p.FPDF_GetPageBoundingBox(page, buf);
          let limit = Math.max(r, mem.HEAPF32[buf / 4 + 2] - 2);
          for (const other of items) {
            const [x, y, , top] = other.box;
            if (
              other !== item &&
              other.text &&
              x >= r - 0.5 &&
              top > b &&
              y < t
            )
              limit = Math.min(limit, Math.max(r, x - 1));
          }
          if (next[2] > limit + 0.25) {
            const factor = (limit - l) / (next[2] - l);
            if (factor < 0.78 || !Number.isFinite(factor))
              throw Error(
                "Too long for this space. Shorten the text to keep the layout intact.",
              );
            p.FPDFPageObj_Transform(o, factor, 0, 0, 1, l * (1 - factor), 0);
          }
          item.box = bounds(o);
          item.text = change.text;
        }
        if (pageNo === inspect) runs.push(...items.filter((i) => i.text));
        if (changes.length && !p.FPDFPage_GenerateContent(page))
          throw Error("Could not rebuild this page.");
      } finally {
        p.FPDFText_ClosePage(tp);
        p.FPDF_ClosePage(page);
      }
    }
    if (!edits.length) return { bytes: data, runs };
    const writer = p.PDFiumExt_OpenFileWriter();
    try {
      if (!p.FPDF_SaveAsCopy(doc, writer, 2))
        throw Error("Cannot save the revised PDF.");
      const n = p.PDFiumExt_GetFileWriterSize(writer),
        ptr = malloc(n);
      try {
        if (!n || !p.PDFiumExt_GetFileWriterData(writer, ptr, n))
          throw Error("Empty PDF output.");
        return { bytes: mem.HEAPU8.slice(ptr, ptr + n) as Uint8Array, runs };
      } finally {
        free(ptr);
      }
    } finally {
      p.PDFiumExt_CloseFileWriter(writer);
    }
  } finally {
    if (doc) p.FPDF_CloseDocument(doc);
    free(src);
    free(buf);
  }
}
