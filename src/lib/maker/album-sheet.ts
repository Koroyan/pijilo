import { albumPixels, type AlbumSpec } from "./spec.ts";

// A small, fixed PDF layout. Only validated numeric dimensions, generated labels and
// re-encoded sRGB JPEGs enter the document. No external fonts or PDF runtime on the server.
export function albumSheet(s: AlbumSpec, photos: Buffer[], slots?: string[]) {
  const { width: w, height: h } = s;
  const count = slots?.length ?? s.count;
  if (photos.length && photos.length !== count) throw Error("photos");
  const cols = Math.min(count, Math.floor(196 / (w + 7)));
  const perSheet = cols * Math.floor(250 / (h + 9));
  const sheets = Math.ceil(count / perSheet);
  const mm = (n: number) => (n * 72 / 25.4).toFixed(4);
  const objects: Buffer[] = [];
  const add = (data: string | Buffer) => objects.push(Buffer.isBuffer(data) ? data : Buffer.from(data, "ascii"));
  const stream = (params: string, data: Buffer) => add(Buffer.concat([
    Buffer.from("<< " + params + " /Length " + data.length + " >>\nstream\n"), data, Buffer.from("\nendstream")
  ]));
  add("<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>");
  add(""); // Page tree, populated after the image streams.
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pages = [];
  for (let page = 0; page < sheets; page++) {
    const labels: string[] = [], images: string[] = [];
    const label = (x: number, y: number, size: number, text: string) =>
      labels.push("BT /F " + size + " Tf " + mm(x) + " " + mm(y) + " Td (" + text + ") Tj ET");
    const line = (x: number, y: number, x2: number, y2: number) =>
      labels.push(mm(x) + " " + mm(y) + " m " + mm(x2) + " " + mm(y2) + " l S");
    labels.push("0.09 0.22 0.20 rg 0.32 G 0.35 w");
    label(11, 282, 13, "PIJILO    /    PHOTO ALBUM");
    label(149, 282, 10, w + " x " + h + " mm     /     " + (page + 1) + " of " + sheets);
    line(11, 278, 199, 278);
    label(11, 270, 9, "Print on A4 at 100% (actual size). Check the 20 mm line before cutting.");
    line(176, 271, 196, 271);
    for (const x of [176,196]) line(x, 270, x, 272);
    for (let j = 0; j < perSheet; j++) {
      const i = page * perSheet + j;
      if (i >= count) break;
      const x = (210 - cols * (w + 7) + 7) / 2 + (j % cols) * (w + 7);
      const y = 258 - h - Math.floor(j / cols) * (h + 9);
      if (photos[i]) {
        const id = stream("/Type /XObject /Subtype /Image /Width " + albumPixels(w) + " /Height " + albumPixels(h) +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode", photos[i]);
        images.push("/P" + i + " " + id + " 0 R");
        labels.push("q " + mm(w) + " 0 0 " + mm(h) + " " + mm(x) + " " + mm(y) + " cm /P" + i + " Do Q");
      } else labels.push(mm(x) + " " + mm(y) + " " + mm(w) + " " + mm(h) + " re S");
      label(x + w / 2 - 1.5, y - 4.5, 7, slots?.[i] === "Cover" ? "Cover" : slots?.[i] === "Back" ? "Back" : String(Number(slots?.[i]) || i + 1).padStart(2, "0"));
      for (const u of [-1,1]) for (const v of [-1,1]) {
        const a = u < 0 ? x : x + w, b = v < 0 ? y : y + h;
        line(a + u * 0.5, b, a + u * 2.4, b);
        line(a, b + v * 0.5, a, b + v * 2.4);
      }
    }
    const content = stream("", Buffer.from(labels.join("\n")));
    pages.push(add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + mm(210) + " " + mm(297) +
      "] /Resources << /Font << /F 3 0 R >> /XObject << " + images.join(" ") + " >> >> /Contents " + content + " 0 R >>"));
  }
  objects[1] = Buffer.from("<< /Type /Pages /Count " + sheets + " /Kids [" + pages.map(p => p + " 0 R").join(" ") + "] >>");
  const chunks = [Buffer.from("%PDF-1.4\n%\xff\xff\xff\xff\n", "latin1")];
  let offset = chunks[0].length;
  const xref = ["xref", "0 " + (objects.length + 1), "0000000000 65535 f "];
  objects.forEach((obj, i) => {
    const chunk = Buffer.concat([Buffer.from(i + 1 + " 0 obj\n"), obj, Buffer.from("\nendobj\n")]);
    xref.push(String(offset).padStart(10, "0") + " 00000 n ");
    chunks.push(chunk);
    offset += chunk.length;
  });
  chunks.push(Buffer.from(xref.join("\n") + "\ntrailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + offset + "\n%%EOF\n"));
  return Buffer.concat(chunks);
}
