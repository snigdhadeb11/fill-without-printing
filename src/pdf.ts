import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
export type Mark = {
  object?: number;
  fallback?: boolean;
  id: number;
  page: number;
  x: number;
  y: number;
  text: string;
  size: number;
  color: string;
};
export function constrain(m: Mark, w: number, h: number, width: number) {
  return {
    ...m,
    x: Math.max(0, Math.min(w - width, m.x)),
    y: Math.max(0, Math.min(h - m.size * 1.4, m.y)),
  };
}
export function validFile(n: number, pages: number) {
  if (n > 25 * 1024 ** 2) throw Error("Choose a file under 25 MB.");
  if (!pages || pages > 100) throw Error("Choose a PDF with 1 to 100 pages.");
}
export async function sample() {
  const d = await PDFDocument.create(),
    bold = await d.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.08, 0.21, 0.2),
    green = rgb(0.05, 0.42, 0.33);
  for (let i = 0; i < 2; i++) {
    const p = d.addPage([560, 690]);
    function label(s: string, x: number, y: number, size = 11, strong = false) {
      p.drawText(s, {
        x,
        y: 690 - y,
        size,
        font: strong ? bold : undefined,
        color: strong ? green : ink,
      });
    }
    label("NORTHSIDE  /  COMMUNITY STUDIO", 40, 50, 10, true);
    label("0" + (i + 1) + "   /   02", 470, 50);
    label(i ? "Workshop details" : "Membership form", 40, 104, 28, true);
    label("Practice form    •    Use fictional details only.", 40, 131);
    const fields = i
      ? [
          "Workshop name",
          "Preferred date",
          "Name on badge",
          "Additional requests",
        ]
      : ["Full name", "Email address", "City", "Date"];
    fields.forEach((f, j) => {
      let y = 184 + j * 82;
      label(f, 40, y, 11, true);
      p.drawLine({
        start: { x: 40, y: 690 - y - 39 },
        end: { x: 520, y: 690 - y - 39 },
        thickness: 0.8,
        color: ink,
      });
    });
    label(i ? "Choose a session" : "Choose a membership", 40, 519, 12, true);
    (i ? ["Morning", "Afternoon"] : ["Individual", "Family"]).forEach(
      (s, k) => {
        p.drawRectangle({
          x: 40 + k * 200,
          y: 125,
          width: 16,
          height: 16,
          borderWidth: 1,
          borderColor: ink,
        });
        label(s, 65 + k * 200, 562, 12);
      },
    );
    label(
      i
        ? "Review both pages before downloading."
        : "Continue to page two for workshop details.",
      40,
      635,
    );
  }
  return d.save();
}
export function measure(m: Mark) {
  const c = document.createElement("canvas").getContext("2d")!;
  c.font = m.size + "px Arial, sans-serif";
  return Math.ceil(c.measureText(m.text).width) + 4;
}
type Viewer = {
  getPage: (n: number) => Promise<{
    getViewport: (o: { scale: number }) => {
      width: number;
      height: number;
      rotation: number;
      convertToPdfPoint: (x: number, y: number) => number[];
    };
  }>;
};
export async function exportPDF(
  bytes: Uint8Array,
  viewer: Viewer,
  marks: Mark[],
) {
  const d = await PDFDocument.load(bytes.slice());
  for (const m of marks) {
    const vp = (await viewer.getPage(m.page)).getViewport({ scale: 1 });
    const w = measure(m),
      h = m.size * 1.4;
    if (m.x + w > vp.width + 0.1 || m.y + h > vp.height + 0.1)
      throw Error(
        "An answer extends beyond page " +
          m.page +
          ". Move it or reduce its size.",
      );
    // Render only the added ink. Preserve original pages, scans and vector content.
    const canvas = document.createElement("canvas");
    canvas.width = w * 3;
    canvas.height = Math.ceil(h * 3);
    const ctx = canvas.getContext("2d")!;
    ctx.scale(3, 3);
    ctx.font = m.size + "px Arial, sans-serif";
    ctx.fillStyle = m.color;
    ctx.fillText(m.text, 2, m.size * 1.04);
    const image = await d.embedPng(canvas.toDataURL());
    const [x, y] = vp.convertToPdfPoint(m.x, m.y + h);
    const [right, top] = vp.convertToPdfPoint(m.x + w, m.y);
    d.getPage(m.page - 1).drawImage(image, {
      x,
      y,
      width: vp.rotation % 180 ? Math.abs(top - y) : Math.abs(right - x),
      height: vp.rotation % 180 ? Math.abs(right - x) : Math.abs(top - y),
      rotate: degrees(vp.rotation),
    });
  }
  return d.save({ updateFieldAppearances: false });
}
