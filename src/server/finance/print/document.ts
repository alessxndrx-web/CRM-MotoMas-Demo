import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export type PrintDocument = {
  title: string;
  reference: string;
  fields: [label: string, value: string][];
  lines?: [code: string, account: string, debit: string, credit: string][];
  note?: string;
};

export const MAX_PRINT_LINES = 200;
export const MAX_PRINT_FIELDS = 100;

export function escapePrintHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'",
};

function splitText(text: string, font: PDFFont, size: number, width: number) {
  const points = new Set(font.getCharacterSet());
  const normalized = [...text.normalize("NFC")].map((char) => /\s/.test(char) ? " " : points.has(char.codePointAt(0)!) ? char : "?").join("");
  const rows: string[] = [];
  let line = "";
  for (const word of normalized.trim().split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      line = candidate;
    } else {
      if (line) rows.push(line);
      line = "";
      for (const char of word) {
        if (font.widthOfTextAtSize(line + char, size) > width) { rows.push(line); line = ""; }
        line += char;
      }
    }
  }
  if (line) rows.push(line);
  return rows;
}

export async function renderPdf(data: PrintDocument) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(data.title);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const blue = rgb(0.09, 0.16, 0.25);
  const muted = rgb(0.3, 0.35, 0.43);
  const margin = 42;
  const width = 595 - 2 * margin;
  let page = pdf.addPage([595, 842]);
  let y = 788;
  const draw = (value: string, size: number, font: PDFFont, color = blue, x = margin) => {
    page.drawText(value, { x, y, font, size, color });
  };
  const reserve = (height: number) => {
    if (y - height >= 55) return;
    page = pdf.addPage([595, 842]);
    y = 788;
  };
  const paragraph = (value: string, size: number, font: PDFFont, color = blue) => {
    for (const line of splitText(value, font, size, width)) {
      reserve(size + 5);
      draw(line, size, font, color);
      y -= size + 5;
    }
  };
  paragraph(data.title, 23, bold);
  paragraph(data.reference, 11, normal, muted);
  y -= 14;
  for (const [label, value] of data.fields) {
    reserve(32);
    paragraph(label, 9, bold, muted);
    paragraph(value || "—", 11, normal);
    y -= 10;
  }
  if (data.lines?.length) {
    const lineHeader = () => {
      draw("Cuenta / concepto", 10, bold);
      draw("Debe", 10, bold, blue, 419);
      draw("Haber", 10, bold, blue, 490);
      y -= 19;
    };
    reserve(48);
    lineHeader();
    for (const [code, name, debit, credit] of data.lines) {
      const wrapped = splitText(`${code}  ${name}`, normal, 10, 370);
      if (y - wrapped.length * 15 - 14 < 55) { reserve(750); lineHeader(); }
      draw(debit, 10, normal, blue, 419);
      draw(credit, 10, normal, blue, 490);
      for (const line of wrapped) {
        reserve(15);
        draw(line, 10, normal);
        y -= 15;
      }
      y -= 7;
    }
  }
  if (data.note) paragraph(data.note, 10, normal, muted);
  const pages = pdf.getPages();
  pages.forEach((item, index) => item.drawText(`MotoMas  |  ${index + 1} / ${pages.length}`, {
    x: margin, y: 30, font: normal, size: 9, color: muted,
  }));
  return pdf.save();
}

export async function printResponse(request: Request, data: PrintDocument) {
  const textValues = [data.title, data.reference, data.note ?? "", ...data.fields.flat(), ...(data.lines ?? []).flat()];
  if (data.fields.length > MAX_PRINT_FIELDS || (data.lines?.length ?? 0) > MAX_PRINT_LINES ||
      textValues.some((value) => value.length > 2_000)) {
    return new Response("El documento excede el tamaño permitido para imprimir. Consulta el detalle en su ficha.", {
      status: 422, headers,
    });
  }
  if (new URL(request.url).searchParams.get("format") === "pdf") {
    try {
      const bytes = await renderPdf(data);
      const name = data.reference.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 80) || "motomas";
      return new Response(new Uint8Array(bytes), { headers: {
        ...headers, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`,
      } });
    } catch {
      console.error("El generador PDF falló. Se ofrece la versión imprimible.");
    }
  }

  const esc = escapePrintHtml;
  const fields = data.fields.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("");
  const table = data.lines?.length ? `<table><thead><tr><th>Código</th><th>Cuenta / concepto</th><th>Debe</th><th>Haber</th></tr></thead><tbody>${data.lines.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : "";
  return new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><title>${esc(data.title)}</title><style>body{margin:36px auto;max-width:780px;padding:0 24px;color:#17273d;font:14px Arial,sans-serif}h1{font-size:26px}dt{font-weight:bold}dd{margin:5px 0 12px}table{border-collapse:collapse;width:100%}th,td{padding:8px;border:1px solid #bac5d2;text-align:left}tr{break-inside:avoid}@media print{button{display:none}@page{size:A4;margin:16mm}body{margin:0;padding:0}}</style><body><button type="button" onclick="window.print()">Imprimir / guardar PDF</button><h1>${esc(data.title)}</h1><p>${esc(data.reference)}</p><dl>${fields}</dl>${table}<p>${esc(data.note)}</p></body></html>`, {
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}
