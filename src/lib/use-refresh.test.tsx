// Tests del hook de refresco tras una action que no navega: `refreshing`
// dura hasta que el árbol refrescado está pintado y SIEMPRE vuelve a false
// cuando el refresco se asienta, traiga o no datos nuevos.
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}));

import { createRouterDouble } from "@/test/router-double";
import { useRefresh } from "./use-refresh";

beforeEach(() => {
  mocks.refresh.mockReset();
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(cleanup);

/**
 * Formulario mínimo: un botón que pide el refresco y se deshabilita mientras
 * dura. `taps` es estado local: si el componente se re-montara volvería a 0.
 */
function Probe() {
  const { refreshing, refresh } = useRefresh();
  const [taps, setTaps] = useState(0);
  return (
    <button
      type="button"
      disabled={refreshing}
      onClick={() => {
        setTaps((n) => n + 1);
        refresh();
      }}
    >
      {refreshing ? "Refrescando" : `Listo (${taps})`}
    </button>
  );
}

// El toque va en un `act` ESPERADO: el refresco deja un render suspendido y
// React pierde su continuación si el `act` síncrono de fireEvent se cierra
// con él a medias (en el navegador eso lo lleva el planificador).
const tap = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button"));
  });

describe("useRefresh", () => {
  it("en reposo no refresca ni bloquea", () => {
    render(<Probe />);
    expect(screen.getByRole("button", { name: "Listo (0)" })).toBeEnabled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refreshing dura hasta que la página nueva está pintada", async () => {
    const router = createRouterDouble();
    mocks.refresh.mockImplementation(router.refresh);
    render(
      <router.Page>
        {(version) => (
          <>
            <p>Datos v{version}</p>
            <Probe />
          </>
        )}
      </router.Page>
    );

    await tap();

    // UN refresco pedido; mientras no llegue, pantalla vieja y botón bloqueado.
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(router.isPending()).toBe(true);
    expect(screen.getByRole("button", { name: "Refrescando" })).toBeDisabled();
    expect(screen.getByText("Datos v0")).toBeInTheDocument();

    await router.settle({ changed: true });

    // Datos nuevos y botón libre llegan en el mismo pintado.
    await waitFor(() =>
      expect(screen.getByText("Datos v1")).toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: "Listo (1)" })).toBeEnabled();
  });

  it("se suelta aunque el refresco no traiga nada nuevo, sin re-montar", async () => {
    const router = createRouterDouble();
    mocks.refresh.mockImplementation(router.refresh);
    render(
      <router.Page>
        {(version) => (
          <>
            <p>Datos v{version}</p>
            <Probe />
          </>
        )}
      </router.Page>
    );

    await tap();
    expect(screen.getByRole("button", { name: "Refrescando" })).toBeDisabled();

    await router.settle({ changed: false });

    // Mismos datos y MISMA instancia (conserva su estado): el botón no se
    // queda muerto esperando una key que no va a cambiar.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Listo (1)" })).toBeEnabled()
    );
    expect(screen.getByText("Datos v0")).toBeInTheDocument();

    // Y sirve para otro intento.
    await tap();
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Refrescando" })).toBeDisabled();
    await router.settle({ changed: false });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Listo (2)" })).toBeEnabled()
    );
  });

  it("si la página re-monta el formulario con otra key, el nuevo nace libre", async () => {
    const router = createRouterDouble();
    mocks.refresh.mockImplementation(router.refresh);
    render(
      <router.Page>{(version) => <Probe key={version} />}</router.Page>
    );

    await tap();
    expect(screen.getByRole("button", { name: "Refrescando" })).toBeDisabled();

    await router.settle({ changed: true });

    // Instancia nueva: estado local a cero y sin bloqueo heredado.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Listo (0)" })).toBeEnabled()
    );
  });

  it("con un router que no hace nada (el mock habitual) se suelta solo", async () => {
    render(<Probe />);

    await tap();

    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Listo (1)" })).toBeEnabled()
    );
  });
});
