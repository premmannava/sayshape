/**
 * A deck as a file to send around: a PDF with one page per slide, each a
 * picture of the slide as the engine draws it. Pictures, so nothing in the
 * file can be edited, and it looks exactly as it did in the chat.
 *
 * It's written here by hand, because the view is one file with nothing loaded
 * from elsewhere: a PDF is a few numbered objects around each picture.
 *
 * Pictures go in without loss, because JPEG smears the edges of text: a PDF
 * takes the pixels themselves, deflated ("rgb"). JPEG is the fallback where
 * the browser can't deflate.
 */

/**
 * One slide's picture and its size in pixels. "rgb" is three bytes a pixel,
 * row by row, deflated in the zlib format (deflated()).
 */
export interface SlidePicture {
  data: Uint8Array;
  format: "jpeg" | "rgb";
  width: number;
  height: number;
}

/** Canvas pixels (four bytes each, as getImageData gives them) without their alpha: three bytes each. */
export function rgbOf(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const out = new Uint8Array((rgba.length / 4) * 3);
  for (let i = 0, o = 0; i < rgba.length; i += 4) {
    out[o++] = rgba[i] ?? 0;
    out[o++] = rgba[i + 1] ?? 0;
    out[o++] = rgba[i + 2] ?? 0;
  }
  return out;
}

/** Bytes deflated in the zlib format, which is what a PDF's FlateDecode reads; null where the browser can't. */
export async function deflated(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

const ascii = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Bytes as base64, in pieces so a long file doesn't overflow the call stack. */
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The bytes of a data: URL's base64 part. */
export function fromDataUrl(url: string): Uint8Array {
  return Uint8Array.from(atob(url.split(",")[1] ?? ""), (c) => c.charCodeAt(0));
}

// ---------------------------------------------------------------- PDF

/** The page's width in points; its height follows each picture's shape (540 for 16:9). */
const PAGE_W = 960;

/** A PDF with a page per picture, each filling its page. */
export function pdfOf(slides: readonly SlidePicture[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (bytes: Uint8Array) => { parts.push(bytes); size += bytes.length; };
  // Objects: 1 the catalog, 2 the page list, then a page, its picture and its drawing commands per slide.
  const begin = (id: number) => { offsets[id] = size; put(ascii(`${id} 0 obj\n`)); };
  const end = () => put(ascii("\nendobj\n"));
  // A comment of high bytes right after the header tells tools the file isn't plain text.
  put(join([ascii("%PDF-1.4\n%"), Uint8Array.of(0xe2, 0xe3, 0xcf, 0xd3), ascii("\n")]));
  begin(1); put(ascii("<< /Type /Catalog /Pages 2 0 R >>")); end();
  begin(2); put(ascii(`<< /Type /Pages /Count ${slides.length} /Kids [${slides.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`)); end();
  slides.forEach((s, i) => {
    const page = 3 + i * 3, image = page + 1, content = page + 2;
    const h = Math.round((PAGE_W * s.height) / Math.max(1, s.width) * 100) / 100;
    begin(page);
    put(ascii(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${h}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`));
    end();
    begin(image);
    put(ascii(`<< /Type /XObject /Subtype /Image /Width ${s.width} /Height ${s.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${s.format === "jpeg" ? "DCTDecode" : "FlateDecode"} /Length ${s.data.length} >>\nstream\n`));
    put(s.data);
    put(ascii("\nendstream"));
    end();
    const draw = `q ${PAGE_W} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    begin(content); put(ascii(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`)); end();
  });
  const count = 3 + slides.length * 3;
  const xref = size;
  const rows = Array.from({ length: count - 1 }, (_, i) => `${String(offsets[i + 1] ?? 0).padStart(10, "0")} 00000 n \n`).join("");
  put(ascii(`xref\n0 ${count}\n0000000000 65535 f \n${rows}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return join(parts);
}
