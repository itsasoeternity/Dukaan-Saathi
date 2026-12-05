/**
 * Turn an on-screen element (a bill, an order) into a PDF and share it.
 * The element is rendered as an image first, so Hindi / Devanagari text looks exactly as on screen.
 * Libraries are loaded only when needed, to keep the app fast to open.
 */

export async function elementToPdf(el: HTMLElement): Promise<Blob> {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  // JPEG keeps the file small enough for WhatsApp (a few hundred KB instead of several MB).
  const img = await toJpeg(el, { pixelRatio: 2, quality: 0.85, backgroundColor: '#ffffff', cacheBust: true, skipFonts: true });
  // One page sized to the content: no awkward page breaks in the middle of a bill.
  const pageW = 210; // mm (A4 width)
  const pageH = Math.max(100, (height / width) * pageW);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [pageW, pageH], compress: true });
  pdf.addImage(img, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
  return pdf.output('blob');
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Can this browser attach files to the share sheet? (Phones yes, most desktops no.) Checked synchronously. */
export function canShareFiles(): boolean {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  try {
    return typeof nav.canShare === 'function' && nav.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] });
  } catch {
    return false;
  }
}

/**
 * On phones, open the share sheet with the PDF attached (WhatsApp is one of the options).
 * Returns false where the browser cannot share files (most desktops); then download instead.
 */
export async function sharePdf(blob: Blob, filename: string, text: string): Promise<boolean> {
  const file = new File([blob], filename, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text, title: filename });
      return true;
    } catch (err) {
      // user closed the share sheet: that's fine, nothing else to do
      if (err instanceof DOMException && err.name === 'AbortError') return true;
    }
  }
  return false;
}
