import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Select, SelectTrigger, SelectValue } from "./select";

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

function triggerClasses(
  props: Omit<React.ComponentProps<typeof SelectTrigger>, "children"> = {}
): string[] {
  render(
    <Select value="a">
      <SelectTrigger aria-label="Cuenta" {...props}>
        <SelectValue placeholder="Cuenta" />
      </SelectTrigger>
    </Select>
  );
  return (screen.getByRole("combobox").getAttribute("class") ?? "").split(/\s+/);
}

describe("SelectTrigger", () => {
  it("chip: 44 px en táctil y 32 px con ratón", () => {
    const chip = triggerClasses();
    expect(chip).toEqual(expect.arrayContaining(["min-h-11", "dense:min-h-8"]));
    expect(chip).not.toContain("min-h-8");
  });

  it("form: mismo alto y tamaño de texto que <Input> en las dos densidades", () => {
    expect(triggerClasses({ variant: "form" })).toEqual(
      expect.arrayContaining(["h-11", "text-base", "dense:h-9", "dense:text-sm"])
    );
  });

  it("quien lo usa sigue pudiendo fijar ancho y alto", () => {
    const custom = triggerClasses({ variant: "form", className: "h-9 w-full" });
    expect(custom).toEqual(expect.arrayContaining(["h-9", "w-full"]));
    expect(custom).not.toContain("h-11");
  });
});
