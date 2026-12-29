import { describe, expect, it } from "vitest";
import { receiptFileLabel, receiptTitle, toReceiptOption } from "./receipts-core";

describe("textos de un comprobante", () => {
  it("se nombra por su referencia y, si no hay, por su archivo", () => {
    expect(receiptTitle({ reference: "TR-1", fileName: "a.pdf" })).toBe("TR-1");
    expect(receiptTitle({ reference: null, fileName: "a.pdf" })).toBe("a.pdf");
    expect(receiptTitle({ reference: "", fileName: null })).toBe("Comprobante");
  });
  it("dice qué guarda", () => {
    expect(receiptFileLabel("application/pdf")).toBe("PDF");
    expect(receiptFileLabel("image/webp")).toBe("Foto");
    expect(
      toReceiptOption({
        id: "r1",
        reference: "TR-1",
        fileName: null,
        fileType: null,
        issuedAt: new Date(2026, 11, 28),
      })
    ).toEqual({
      id: "r1",
      title: "TR-1",
      subtitle: "28 dic 2026 · Referencia",
    });
  });
});
