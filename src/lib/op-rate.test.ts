import { describe, expect, it } from "vitest";
import {
  amountOrNull,
  convertOpAmount,
  flipRate,
  linesPayload,
  suggestOpRate,
} from "./op-rate";
import { buildPairMap } from "./rate-resolve";

const USD = { id: "usd", code: "USD", decimalPlaces: 2 };
const CUP = { id: "cup", code: "CUP", decimalPlaces: 0 };
const pairs = buildPairMap([{ fromId: "usd", toId: "cup", rateScaled: 4_000_000 }]);

describe("suggestOpRate", () => {
  it("propone la dirección con número ≥ 1, se mire desde donde se mire", () => {
    expect(suggestOpRate(pairs, "usd", "cup", null)).toEqual({
      rate: "400",
      direction: "AMOUNT_TO_ACCOUNT",
    });
    expect(suggestOpRate(pairs, "cup", "usd", null)).toEqual({
      rate: "400",
      direction: "ACCOUNT_TO_AMOUNT",
    });
  });

  it("sin tasa definida no propone nada", () => {
    expect(suggestOpRate(new Map(), "usd", "cup", null)).toBeNull();
  });
});

describe("convertOpAmount", () => {
  it("convierte en las dos direcciones", () => {
    expect(convertOpAmount("10", USD, CUP, "400", "AMOUNT_TO_ACCOUNT")).toBe(4000);
    expect(convertOpAmount("4000", CUP, USD, "400", "ACCOUNT_TO_AMOUNT")).toBe(1000);
  });

  it("null con el monto o la tasa a medias", () => {
    expect(convertOpAmount("", USD, CUP, "400", "AMOUNT_TO_ACCOUNT")).toBeNull();
    expect(convertOpAmount("10", USD, CUP, "0", "AMOUNT_TO_ACCOUNT")).toBeNull();
    expect(convertOpAmount("10", USD, CUP, "x", "AMOUNT_TO_ACCOUNT")).toBeNull();
  });
});

describe("textos", () => {
  it("amountOrNull, flipRate y linesPayload", () => {
    expect(amountOrNull("12.5", USD)).toBe(1250);
    expect(amountOrNull("0", USD)).toBeNull();
    expect(amountOrNull("5", undefined)).toBeNull();
    expect(flipRate("400")).toBe("0.0025");
    expect(flipRate("")).toBe("");
    expect(linesPayload({ a: 2, b: 0 })).toEqual([
      { denominationId: "a", quantity: 2 },
    ]);
    expect(linesPayload({ b: 0 })).toBeUndefined();
  });
});
