"use client";

/**
 * Client-side document preparation:
 *  - PDFs keep their original bytes; we only read the text layer (and render a
 *    page image for handwritten scans so the AI can still read them).
 *  - Images are combined into a single PDF (only when the student says they are
 *    pages of one document) and a preview image is produced for analysis.
 */
export type PreparedDoc = {
  pdf: File;
  pdfName: string;
  text: string;
  imageDataUrl: string | null;
  pageCount: number;
};

const MAX_TEXT = 20000;

async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

async function extractPdf(file: File): Promise<PreparedDoc> {
  const pdfjs = await loadPdfJs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data: bytes }).promise;
  let text = "";
  const pagesToRead = Math.min(doc.numPages, 6);
  for (let i = 1; i <= pagesToRead; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (pageText) text += `${pageText}\n`;
    if (text.length > MAX_TEXT) break;
  }

  let imageDataUrl: string | null = null;
  if (text.trim().length < 40) {
    // Likely a scan or handwritten notes – render page 1 for vision analysis.
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2.2, 1100 / base.width);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      await page.render({ canvasContext: ctx, viewport } as never).promise;
      imageDataUrl = canvas.toDataURL("image/jpeg", 0.82);
    }
  }

  const pdfName = file.name.replace(/\.[^.]+$/, "") + ".pdf";
  return {
    pdf: new File([bytes], pdfName, { type: "application/pdf" }),
    pdfName,
    text: text.slice(0, MAX_TEXT),
    imageDataUrl,
    pageCount: doc.numPages,
  };
}

async function imageToJpeg(file: File): Promise<{ dataUrl: string; blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser could not read that image.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Image conversion failed."))), "image/jpeg", 0.85);
  });
  return { dataUrl, blob, width, height };
}

async function imagesToPdf(files: File[], name: string): Promise<PreparedDoc> {
  const { PDFDocument } = await import("pdf-lib");
  const pdfDoc = await PDFDocument.create();
  let preview: string | null = null;

  for (const file of files) {
    const { dataUrl, blob, width, height } = await imageToJpeg(file);
    if (!preview) preview = dataUrl;
    const jpgBytes = new Uint8Array(await blob.arrayBuffer());
    const embedded = await pdfDoc.embedJpg(jpgBytes);
    const maxW = 595;
    const maxH = 842;
    const scale = Math.min(1, maxW / width, maxH / height);
    const page = pdfDoc.addPage([width * scale, height * scale]);
    page.drawImage(embedded, { x: 0, y: 0, width: width * scale, height: height * scale });
  }

  const out = await pdfDoc.save();
  const pdfName = name.replace(/\.[^.]+$/, "") + ".pdf";
  return {
    pdf: new File([out as unknown as BlobPart], pdfName, { type: "application/pdf" }),
    pdfName,
    text: "",
    imageDataUrl: preview,
    pageCount: files.length,
  };
}

export async function prepareDocument(files: File[], sameDocument: boolean): Promise<PreparedDoc> {
  if (!files.length) throw new Error("Choose a file first.");
  const first = files[0];
  const isPdf = first.type === "application/pdf" || /\.pdf$/i.test(first.name);
  if (isPdf) {
    if (files.length > 1) throw new Error("Upload one PDF at a time.");
    if (first.size > 15 * 1024 * 1024) throw new Error("That PDF is larger than 15 MB.");
    return extractPdf(first);
  }
  const images = files.filter((f) => /^image\//.test(f.type));
  if (images.length !== files.length) throw new Error("Only PDF, JPG, JPEG, PNG or WebP files are supported.");
  if (images.length > 1 && !sameDocument) {
    throw new Error("Tick “these are pages of one document” to combine images, or upload them one by one.");
  }
  if (images.length > 12) throw new Error("Combine at most 12 pages at a time.");
  const name = images.length === 1 ? images[0].name : "Scanned_Notes";
  return imagesToPdf(images, name);
}
