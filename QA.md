# Verification · release 1

Eight Node tests cover sample generation, bounds and file limits. Run with npm test.

## Browser exercise

Tested the production bundle on a local HTTP server in headless Chromium using Playwright. Only generated documents were used.

- At 1280 × 800, enter text and a tick, undo and redo, change pages and type immediately after clicking. Review and download. PyMuPDF found two pages with two added images on each. Return to editing and resize to 390 × 800.
- At 390 × 800, import a synthetic four-page PDF with a crop box inset from the media box and page rotations of 0, 90, 180 and 270 degrees. Place text at (60, 80) CSS pixels on each page. Reopen the downloaded file in PyMuPDF and map each embedded image rectangle through the page rotation matrix. All four placements were within 3 CSS pixels horizontally and 2 vertically of the target, including ink padding.

This checks geometry, not human legibility. Physical touch devices, Safari, assistive technology, very large scans and complex interactive PDFs still need separate coverage. See RESEARCH.md for proposed user testing.
