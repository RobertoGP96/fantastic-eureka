import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DueBadge } from "./due-badge";

// «Hoy» fijo: el badge calcula los días contra el reloj al pintar.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 9, 0));
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Mediodía local de hoy + n días (así se guardan los vencimientos). */
const inDays = (n: number) => new Date(2026, 11, 16 + n, 12, 0);

function renderBadge(ui: React.ReactElement): HTMLElement {
  const { container } = render(ui);
  const badge = container.querySelector<HTMLElement>('[data-slot="badge"]');
  if (!badge) throw new Error("No se pintó el badge");
  return badge;
}

/** Nodos de TEXTO directos del badge (el icono es un elemento, no cuenta). */
function textRuns(badge: HTMLElement): string[] {
  return [...badge.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? "");
}

describe("DueBadge", () => {
  it("vencida → danger, con los días de atraso", () => {
    const badge = renderBadge(<DueBadge dueAt={inDays(-3)} />);
    expect(badge).toHaveTextContent("Vencida hace 3 días");
    expect(badge.className).toContain("bg-danger-bg");
  });

  it("hoy y mañana → warn", () => {
    const today = renderBadge(<DueBadge dueAt={inDays(0)} />);
    expect(today).toHaveTextContent("Vence hoy");
    expect(today.className).toContain("bg-warn-bg");
    cleanup();

    const tomorrow = renderBadge(<DueBadge dueAt={inDays(1)} />);
    expect(tomorrow).toHaveTextContent("Vence mañana");
    expect(tomorrow.className).toContain("bg-warn-bg");
  });

  it("a partir de dos días → neutral", () => {
    const badge = renderBadge(<DueBadge dueAt={inDays(5)} />);
    expect(badge).toHaveTextContent("En 5 días");
    expect(badge.className).toContain("bg-subtle");
    expect(badge.className).not.toContain("bg-warn-bg");
    expect(badge.className).not.toContain("bg-danger-bg");
  });

  it("con prefijo, la frase entera es UN solo nodo de texto", () => {
    const badge = renderBadge(
      <DueBadge dueAt={inDays(30)} prefix="Próxima cuota" />
    );
    // Los tests E2E buscan «Próxima cuota · En N días» como frase completa.
    expect(textRuns(badge)).toEqual(["Próxima cuota · En 30 días"]);
  });

  it("sin prefijo tampoco parte el texto", () => {
    const badge = renderBadge(<DueBadge dueAt={inDays(0)} />);
    expect(textRuns(badge)).toEqual(["Vence hoy"]);
  });

  it("lleva el icono de calendario salvo que se pida sin él", () => {
    const withIcon = renderBadge(<DueBadge dueAt={inDays(2)} />);
    const icon = withIcon.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute("aria-hidden", "true");
    cleanup();

    const bare = renderBadge(<DueBadge dueAt={inDays(2)} icon={false} />);
    expect(bare.querySelector("svg")).toBeNull();
    expect(bare).toHaveTextContent("En 2 días");
  });

  it("acepta clases extra sin perder las del tono", () => {
    const badge = renderBadge(
      <DueBadge dueAt={inDays(-1)} className="whitespace-normal" />
    );
    expect(badge).toHaveTextContent("Vencida ayer");
    expect(badge.className).toContain("whitespace-normal");
    expect(badge.className).toContain("bg-danger-bg");
  });
});
