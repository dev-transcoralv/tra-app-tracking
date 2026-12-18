import { authFetch, setUnauthorizedHandler } from "../http";
import { setToken, deleteToken } from "../../../utils/secureToken";
import { login } from "../login";
import { getOrder, updateHours, updateTrip } from "../order";
import { createOrUpdateGuide, deleteGuide } from "../guide";
import { getListLeaves } from "../leave";

/**
 * Etapa 1 de la revisión T-Track: la app guardaba el token JWT pero no lo
 * enviaba, y Odoo identificaba al conductor solo por el employee_id de la URL.
 * Ahora toda llamada a /tra/* (menos /tra/login) lleva Authorization: Bearer,
 * y un 401 cierra la sesión.
 */

const BASE = "https://odoo.test";
const TOKEN = "jwt-de-prueba";
const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

function respond(status: number, body: unknown = {}) {
  fetchMock.mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

function lastInit(): RequestInit {
  return fetchMock.mock.calls[fetchMock.mock.calls.length - 1][1];
}

function lastHeaders(): Record<string, string> {
  return (lastInit().headers ?? {}) as Record<string, string>;
}

beforeEach(async () => {
  fetchMock.mockReset();
  setUnauthorizedHandler(null);
  await setToken(TOKEN);
});

describe("authFetch", () => {
  test("agrega Authorization: Bearer con el token guardado", async () => {
    respond(200);
    await authFetch(`${BASE}/tra/orders/1`);
    expect(lastHeaders().Authorization).toBe(`Bearer ${TOKEN}`);
  });

  test("conserva los encabezados que ya traía el pedido", async () => {
    respond(200);
    await authFetch(`${BASE}/tra/orders/1`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
    });
    expect(lastInit().method).toBe("PUT");
    expect(lastHeaders()).toEqual({
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN}`,
    });
  });

  test("sin token guardado no inventa el encabezado", async () => {
    await deleteToken();
    respond(200);
    await authFetch(`${BASE}/tra/orders/1`);
    expect(lastHeaders().Authorization).toBeUndefined();
  });

  test("un 401 avisa al manejador registrado y devuelve la respuesta", async () => {
    const handler = jest.fn();
    setUnauthorizedHandler(handler);
    respond(401, { error: "Token inválido" });
    const res = await authFetch(`${BASE}/tra/orders/1`);
    expect(res.status).toBe(401);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  test.each([200, 400, 403, 404, 500])(
    "un %i no dispara el cierre de sesión",
    async (status) => {
      const handler = jest.fn();
      setUnauthorizedHandler(handler);
      respond(status);
      await authFetch(`${BASE}/tra/orders/1`);
      expect(handler).not.toHaveBeenCalled();
    },
  );

  test("quitar el manejador evita llamadas posteriores", async () => {
    const handler = jest.fn();
    const remove = setUnauthorizedHandler(handler);
    remove();
    respond(401);
    await authFetch(`${BASE}/tra/orders/1`);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("servicios de Odoo envían el token", () => {
  test("getOrder (GET sin opciones)", async () => {
    respond(200, { id: 42 });
    await getOrder(42);
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/tra/orders/42`,
      expect.objectContaining({
        headers: { Authorization: `Bearer ${TOKEN}` },
      }),
    );
  });

  test("updateHours (cambio de horas)", async () => {
    respond(200, { id: 42 });
    await updateHours(42, "arrival_time_load" as never);
    expect(lastHeaders().Authorization).toBe(`Bearer ${TOKEN}`);
  });

  test("updateTrip (update_order)", async () => {
    respond(200, { id: 42 });
    await updateTrip(42, {} as never);
    expect(lastHeaders().Authorization).toBe(`Bearer ${TOKEN}`);
  });

  test("createOrUpdateGuide (subida con foto)", async () => {
    respond(200, { id: 1 });
    await createOrUpdateGuide(42, { name: "G-1" } as never);
    expect(lastHeaders().Authorization).toBe(`Bearer ${TOKEN}`);
  });

  test("deleteGuide (borrado)", async () => {
    respond(200, "ok");
    await deleteGuide(5);
    expect(lastHeaders().Authorization).toBe(`Bearer ${TOKEN}`);
  });

  test("getListLeaves (permisos)", async () => {
    respond(200, { results: [] });
    await getListLeaves({ page: 1, driverId: 7, state: "all" } as never);
    expect(lastHeaders().Authorization).toBe(`Bearer ${TOKEN}`);
  });

  test("login NO envía token (todavía no hay sesión)", async () => {
    respond(200, { token: "nuevo", employee: {} });
    await login("usuario", "clave");
    expect(lastHeaders().Authorization).toBeUndefined();
  });
});
