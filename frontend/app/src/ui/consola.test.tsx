/** La consola frente a los permisos y a los fallos de Wazuh: no afirma nada que el servidor no haya confirmado. */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/api", async (original) => {
  const real = await original<typeof import("../lib/api")>();
  const doble: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(real)) doble[k] = typeof v === "function" ? vi.fn(async () => []) : v;
  return doble;
});

import * as api from "../lib/api";
import { store } from "../store";
import { setUser } from "../store/authSlice";
import AboutView from "./AboutView";
import DashboardSuperFinal from "./DashboardSuperFinal";
import IntelIocs from "./intel/IntelIocs";
import { KpiCard, Toaster } from "./premium/widgets";
import { Activity } from "lucide-react";

const IP = { id: 5, value: "203.0.113.5", ioc_type: "ip", status: "watchlist", malicious_score: 4, total_engines: 90 };
const entrar = (role: string) => store.dispatch(setUser({ id: 1, username: "u", email: "u@valhalla.test", is_active: true, is_superuser: false, role, security_rank: "L1" }));
const pintar = async (ui: React.ReactNode) => { await act(async () => { render(<Provider store={store}>{ui}<Toaster /></Provider>); }); };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  vi.mocked(api.listIOCs).mockResolvedValue([IP]);
  vi.mocked(api.blockIp).mockReset();
  vi.mocked(api.updateIOC).mockReset();
  vi.mocked(api.addIOC).mockReset();
});

describe("registro de IOC", () => {
  it("si Wazuh rechaza el bloqueo, la consola enseña el motivo y no marca la IP por su cuenta", async () => {
    entrar("analista");
    vi.mocked(api.blockIp).mockRejectedValue(new Error('HTTP 502: {"detail":"Wazuh no confirmó el bloqueo"}'));
    await pintar(<IntelIocs es />);
    fireEvent.click(await screen.findByTitle(/Cambiar estado/));
    await screen.findByText(/Wazuh no confirmó el bloqueo/);
    expect(api.blockIp).toHaveBeenCalledWith(IP.value);
    expect(api.updateIOC).not.toHaveBeenCalled();
    expect(api.addIOC).not.toHaveBeenCalled();
  });

  it("un lector ve la lista, pero no puede cambiar estados ni borrar", async () => {
    entrar("viewer");
    await pintar(<IntelIocs es />);
    expect((await screen.findByTitle("Solo administrador o analista") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /Eliminar/ })).toBeNull();
  });
});

describe("vista general", () => {
  const panel = (siem: boolean) => vi.mocked(api.getDashboardSummary).mockResolvedValue({
    status: siem ? "operational" : "degraded", siem_available: siem,
    metrics: siem ? { total_alerts_24h: 5400, critical_alerts: 12, tickets_open: 3, by_severity: { critical: 12, high: 388, medium: 2000, low: 3000 } }
      : { total_alerts_24h: null, critical_alerts: null, tickets_open: 3 },
  });

  it("con el indexador caído avisa y no enseña ceros", async () => {
    entrar("analista"); panel(false);
    vi.mocked(api.getRecentAlerts).mockRejectedValue(new Error("HTTP 503"));
    await pintar(<DashboardSuperFinal lang="es" />);
    expect((await screen.findByRole("alert")).textContent).toContain("no responde");
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("la severidad cuenta todo el periodo, no solo las últimas 100 alertas", async () => {
    entrar("analista"); panel(true);
    vi.mocked(api.getRecentAlerts).mockResolvedValue([]);
    await pintar(<DashboardSuperFinal lang="es" />);
    await waitFor(() => expect(screen.getByText("5400 alertas")).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

it("una cifra desconocida se pinta como «—» y un cero como 0", () => {
  const { container, rerender } = render(<KpiCard icon={Activity} label="x" value={null} />);
  expect(container.querySelector(".vx-kpi__value")?.textContent).toBe("—");
  rerender(<KpiCard icon={Activity} label="x" value={0} />);
  expect(container.querySelector(".vx-kpi__value")?.textContent).toBe("0");
});

it("Acerca de acredita a todo el equipo, en los dos idiomas", () => {
  const { rerender } = render(<AboutView lang="es" />);
  const equipo = ["Santiago Visso", "Julieta Tenti", "Yoandy Ramírez Delgado", "Rosalino Martínez", "Santiago de Prada"];
  for (const n of equipo) expect(screen.getByText(n)).toBeTruthy();
  rerender(<AboutView lang="en" />);
  for (const n of equipo) expect(screen.getByText(n)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Team" })).toBeTruthy();
});
