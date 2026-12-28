import { describe, expect, it, vi } from "vitest";
import { createStaleCache } from "./stale-cache";

function setup(load: () => Promise<string>) {
  const clock = { now: 0 };
  const read = createStaleCache({
    load,
    ttlMs: 100,
    maxStaleMs: 1_000,
    retryMs: 50,
    now: () => clock.now,
  });
  return { clock, read };
}

describe("createStaleCache", () => {
  it("no vuelve a pedir hasta que vence el plazo", async () => {
    const load = vi.fn().mockResolvedValueOnce("a").mockResolvedValueOnce("b");
    const { clock, read } = setup(load);
    expect(await read()).toBe("a");
    clock.now = 99;
    expect(await read()).toBe("a");
    expect(load).toHaveBeenCalledTimes(1);
    clock.now = 100;
    expect(await read()).toBe("b");
  });

  it("las lecturas simultáneas comparten la petición", async () => {
    const load = vi.fn().mockResolvedValue("a");
    const { read } = setup(load);
    expect(await Promise.all([read(), read()])).toEqual(["a", "a"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("si la recarga falla sirve el dato anterior, pero no para siempre", async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce("a")
      .mockRejectedValue(new Error("caída"));
    const { clock, read } = setup(load);
    await read();
    clock.now = 500;
    expect(await read()).toBe("a");
    clock.now = 1_000;
    await expect(read()).rejects.toThrow("caída");
  });

  it("tras un fallo espera antes de reintentar", async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("caída"))
      .mockResolvedValueOnce("a");
    const { clock, read } = setup(load);
    await expect(read()).rejects.toThrow("caída");
    clock.now = 49;
    await expect(read()).rejects.toThrow("caída");
    expect(load).toHaveBeenCalledTimes(1);
    clock.now = 50;
    expect(await read()).toBe("a");
  });
});
