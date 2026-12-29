import { describe, expect, it } from "vitest";
import {
  cleanFileName,
  fitWithin,
  fmtFileSize,
  isReceiptFileType,
  sniffFileType,
} from "./receipt-file";

const bytes = (...parts: (string | number)[]) =>
  Uint8Array.from(
    parts.flatMap((part) =>
      typeof part === "number" ? [part] : [...part].map((c) => c.charCodeAt(0))
    )
  );

describe("sniffFileType", () => {
  it("reconoce los formatos admitidos por su contenido", () => {
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffFileType(bytes(0x89, "PNG\r\n\x1a\n"))).toBe("image/png");
    expect(sniffFileType(bytes("RIFF", 1, 2, 3, 4, "WEBPVP8 "))).toBe(
      "image/webp"
    );
    expect(sniffFileType(bytes("%PDF-1.7"))).toBe("application/pdf");
  });

  it("rechaza lo demás, aunque se llame .jpg", () => {
    for (const text of ["", "<svg onload=alert(1)>", "<html>", "RIFF1234WAVE"]) {
      expect(sniffFileType(bytes(text))).toBeNull();
    }
  });
});

describe("cleanFileName", () => {
  it("quita ruta y controles y pone la extensión del tipo real", () => {
    expect(cleanFileName('C:\\fotos\\re"cibo\n.html', "image/jpeg")).toBe(
      "recibo.jpg"
    );
    expect(cleanFileName("../../.pdf", "application/pdf")).toBe(
      "comprobante.pdf"
    );
    expect(cleanFileName("x".repeat(300), "image/png")).toHaveLength(84);
  });
});

describe("medidas y tamaños", () => {
  it("reduce sin deformar y nunca amplía", () => {
    expect(fitWithin(4000, 3000, 1800)).toEqual({ width: 1800, height: 1350 });
    expect(fitWithin(800, 600, 1800)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10_000, 1, 100)).toEqual({ width: 100, height: 1 });
  });
  it("escribe el peso en KB o MB", () => {
    expect(fmtFileSize(10)).toBe("1 KB");
    expect(fmtFileSize(820 * 1024)).toBe("820 KB");
    expect(fmtFileSize(1.44 * 1024 * 1024)).toBe("1,4 MB");
  });
  it("isReceiptFileType no acepta claves heredadas", () => {
    expect(isReceiptFileType("image/png")).toBe(true);
    expect(isReceiptFileType("toString")).toBe(false);
  });
});
