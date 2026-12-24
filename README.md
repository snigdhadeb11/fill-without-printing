# Fill Without Printing

[Open the editor](https://snigdhadeb11.github.io/fill-without-printing/) · [Product case study](https://snigdhadeb11.github.io/product-portfolio/fill-without-printing.html) · [Requirements](PRODUCT.md) · [Pilot plan](RESEARCH.md)

A flat PDF can look like a form but have nowhere to type. This tool adds answers on top of the original pages and lets you inspect the generated file before saving it.

## Change existing wording

Choose **Edit existing text**, then click a highlighted item such as Membership form. Change the selected text and press Enter or Apply. Clearing it offers Remove text. Undo and redo work across both modes. Review PDF opens the actual result.

PDFium runs locally on demand. It rewrites supported page text objects, retaining the original styling where possible. Missing glyphs can trigger a similar standard font. Choose Use similar font to force a substitute. Check the output carefully. Long entries may be compressed slightly or rejected to limit overlap. Text runs can be smaller than a sentence. There is no paragraph reflow, OCR or secure redaction. Images, outlined lettering, nested objects and previous raster answers cannot be edited this way. Use your original unsigned source and only edit documents you have permission to change.

## Try it without a personal document

1. Select **Try sample form**. Click the blank space above the Full name line and type Mira Patel.
2. Choose **Tick** and tap the Individual box. Select a mark and drag its handle to reposition it. The handle also accepts arrow keys.
3. Advance to page two. Add a date, then try undo and redo.
4. Choose **Review PDF**. Check both pages and return to Edit if needed. **Download PDF** saves the exact reviewed bytes under a new name.

## Privacy and limits

Files and answers stay in tab memory. No upload endpoint, saved profile or analytics. The host serves app assets and may log ordinary web requests. Closing or refreshing loses edits. Keep your own copy and use a trusted device.

Use unlocked, unsigned, flat PDFs up to 25 MiB and 100 pages. Each entry holds one line of up to 240 characters. The editor adds transparent image marks to preserve system font rendering. Text added with the Text tool is not searchable or accessible to screen readers. Review scripts and uncommon glyphs on your device. Original content, metadata and embedded elements may remain. This is not a redaction tool, signature service or document sanitizer. Avoid modifying digitally signed files. Large scans can exceed browser memory even within the file limit.

## Development

Use Node 24. Run `npm ci`, `npm test`, then `npm run dev`. For release, run `npm run build` and commit the complete docs directory alongside the source. GitHub Pages serves main /docs. Build artifacts use relative paths.

React and TypeScript manage editing and history. PDF.js renders a page at a time with a same-origin worker. Mark positions use viewport coordinates independent of zoom. On export, pdf-lib writes ink onto a fresh copy using PDF.js coordinate conversion for rotation and cropping. The review renderer reads the exported bytes. See [verification notes](QA.md).
