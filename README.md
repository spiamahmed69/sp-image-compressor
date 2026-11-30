# SP Image Compressor

Compress JPEG, PNG and WebP images entirely in your browser — resize, set quality or a target file size, compare before and after, and download images one by one or as a ZIP file.

**Live site:** https://spiamahmed69.github.io/sp-image-compressor/

Part of the [SP Siam Ahmed Projects](https://github.com/spiamahmed69) collection. Developed by **SP Siam Ahmed** — Full Stack Web Developer, CEO Nlith Agency.

## Features

- Drag-and-drop and multi-file upload (JPEG, PNG, WebP, GIF — GIFs are read as a still image, first frame)
- Output formats: JPEG, PNG, WebP
- Quality slider (JPEG/WebP; PNG is lossless, so quality is ignored)
- Resize by maximum width / height, aspect ratio always kept, never upscaled
- Target file size: quality is lowered step by step until the file fits — or the tool says honestly that it cannot reach the target
- Before / after comparison slider
- Per-image settings, batch totals (original vs compressed, percentage saved)
- Download each image individually (with a configurable filename suffix) or all as a ZIP
- Fully client-side: no server, no upload, no account

## How it works

Images are read with `FileReader` / `URL.createObjectURL`, drawn onto a `<canvas>`, and re-encoded with `canvas.toBlob()`. The ZIP download is built by a small self-contained ZIP writer in `js/modules/zip.js` (stored entries, standard CRC-32, no external library or CDN).

## Tech

HTML5 + CSS3 + Vanilla JavaScript (ES6+). No build step, no framework, no external network dependency for the core tool.

## Run locally

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000/

## Privacy

Nothing is uploaded anywhere. All processing happens in the browser; closing the tab removes everything.
