#!/usr/bin/env node
/**
 * Recorre la demo compilada en un navegador real y falla si algo se rompe: errores de consola,
 * rutas sin datos, desbordes horizontales, texto sin traducir o acciones que no funcionan.
 *
 *   cd frontend && npm run build:demo && node ../scripts/demo/probar.mjs [carpeta-capturas]
 *   PW_MODULE=/ruta/a/playwright si no está instalado en el proyecto.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";

const { chromium } = createRequire(import.meta.url)(process.env.PW_MODULE ?? resolve("node_modules/playwright"));
const RAIZ = resolve(import.meta.dirname, "../../frontend/app/dist-demo");
const BASE = "/Proyecto-Master-Ciberseguridad-Evolve-Yoandy/";
const capturas = process.argv[2];
if (capturas) mkdirSync(capturas, { recursive: true });

const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff" };
const servidor = createServer((q, r) => {
  const ruta = new URL(q.url, "http://x").pathname;
  const f = join(RAIZ, ruta === BASE ? "index.html" : ruta.replace(BASE, ""));
  if (!ruta.startsWith(BASE) || !f.startsWith(RAIZ) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
  r.writeHead(200, { "content-type": TIPOS[extname(f)] ?? "application/octet-stream" });
  createReadStream(f).pipe(r);
}).listen(0);
await new Promise((ok) => servidor.once("listening", ok));
const URL_DEMO = `http://localhost:${servidor.address().port}${BASE}`;

const VISTAS = ["overview", "siem", "cowrie", "intel", "threatmap", "cveintel", "workspace", "runbooks", "reports", "assets", "bifrost", "system", "audit", "monitors", "users", "settings", "profile", "about"];
const fallos = [];
let hechas = 0;
const comprobar = (ok, que) => { hechas++; if (!ok) { fallos.push(que); console.log("FALLO", que); } };

const navegador = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});
async function abrir({ ancho = 1440, alto = 900, tema = "dark", idioma = "es" } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: alto }, reducedMotion: "reduce", hasTouch: ancho < 900, locale: "es-ES" });
  await ctx.addInitScript(([t, l]) => { if (!localStorage.valhalla_theme) { localStorage.valhalla_theme = t; localStorage.valhalla_lang = l; } }, [tema, idioma]);
  // Solo el mapa pide algo fuera (teselas de Esri): se corta para que la prueba no dependa de la red
  const fuera = new Set();
  await ctx.route((u) => u.hostname !== "localhost" && !u.protocol.startsWith("blob") && !u.protocol.startsWith("data"), (r) => { fuera.add(new URL(r.request().url()).hostname); return r.abort(); });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(`excepción: ${e.message}`));
  p.on("console", (m) => { if ((m.type() === "error" && !/ERR_FAILED/.test(m.text())) || m.text().startsWith("[demo]")) errores.push(m.text()); });
  await p.goto(URL_DEMO);
  await p.waitForSelector(".vx-overview, .login-screen");
  return { p, ctx, errores, fuera };
}
const ir = (p, vista) => p.evaluate((v) => window.dispatchEvent(new CustomEvent("navigate-to-view", { detail: { view: v } })), vista);

async function recorrido(nombre, opciones) {
  const { p, ctx, errores, fuera } = await abrir(opciones);
  comprobar(await p.evaluate(() => document.body.dataset.theme) === (opciones.tema ?? "dark"), `${nombre}: tema guardado`);
  for (const v of VISTAS) {
    errores.length = 0;
    await ir(p, v);
    // La vista se carga aparte y entra con un fundido: se mira cuando ya se ha asentado
    await p.waitForTimeout(350);
    await p.waitForFunction(() => {
      const c = document.querySelector(".main-content");
      return c && c.innerText.trim().length >= 40 && ![...c.querySelectorAll("*")].slice(0, 12).some((e) => { const s = getComputedStyle(e); return /blur\((?!0)/.test(s.filter) || Number(s.opacity) < 0.99; });
    }, null, { timeout: 5000 }).catch(() => {});
    await p.waitForFunction(() => !document.querySelector(".main .ex-state__spin"), null, { timeout: 5000 }).catch(() => errores.push("se queda cargando"));
    const vacio = await p.evaluate(() => (document.querySelector(".main-content")?.innerText.trim().length ?? 0) < 40);
    const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    comprobar(!errores.length, `${nombre} · ${v}: ${errores.slice(0, 3).join(" | ")}`);
    comprobar(!vacio, `${nombre} · ${v}: pantalla vacía`);
    comprobar(sobra <= 0, `${nombre} · ${v}: desborda ${sobra}px`);
    if (opciones.idioma === "en" && v !== "runbooks") { // los runbooks los escribe el equipo: no se traducen
      const sueltos = await p.evaluate(() => (document.querySelector(".sidenav")?.innerText + " " + document.querySelector(".main-content").innerText + [...document.querySelectorAll("[title],[placeholder],[aria-label]")].map((e) => [e.title, e.placeholder, e.ariaLabel].join(" ")).join(" "))
        .match(/\b(hace \d+|Cargando|Actualizar|Usuarios|Sesión|Sesiones|Alertas|Crítica|Crítico|Riesgo|Buscar|Guardar|Cerrar|Sistema|Duración|Incidentes|Ninguna?|Últim[oa]s?|Mantén)\b/g) ?? []);
      comprobar(!sueltos.length, `${nombre} · ${v}: sin traducir ${[...new Set(sueltos)].slice(0, 5)}`);
    }
    if (capturas) await p.screenshot({ path: join(capturas, `${nombre}-${v}.jpg`), type: "jpeg", quality: 80 });
  }
  comprobar([...fuera].every((h) => h === "server.arcgisonline.com"), `${nombre}: pide a ${[...fuera]}`);
  await ctx.close();
}

async function acciones() {
  const { p, ctx, errores } = await abrir();
  // Crear un incidente desde una alerta y verlo en el contador
  await p.locator(".vx-table__row").first().getByRole("button", { name: "INC" }).click();
  await p.waitForSelector("text=/Incidente #\\d+ creado|vinculada al incidente|ya pertenece/");
  // Cambiar la ventana de tiempo cambia las cifras
  const total = () => p.locator(".vx-kpi__value").first().innerText();
  const dia = await total();
  await p.locator(".vx-seg button").nth(2).click();
  await p.waitForFunction((x) => document.querySelector(".vx-kpi__value").innerText !== x, dia);
  comprobar(Number((await total()).replace(/\D/g, "")) > Number(dia.replace(/\D/g, "")), "7 días tiene más alertas que 24 h");
  // La campana no vuelve a «sin leer» sola
  const campana = p.getByRole("button", { name: /NOTIFICACIONES/i });
  await campana.click();
  await p.keyboard.press("Escape");
  await p.mouse.click(400, 500);
  await p.waitForTimeout(16_000);
  comprobar(await campana.locator(".vp-badge").count() === 0, "la campana sigue leída tras refrescar");
  // Buscador y ayuda
  await p.keyboard.press("Control+k");
  await p.keyboard.type("acerca");
  await p.keyboard.press("Enter");
  await p.waitForSelector("text=Yoandy Ramírez Delgado");
  // Cerrar sesión y volver a entrar
  await p.locator(".vp-user").click();
  await p.getByRole("menuitem", { name: /Salir|Cerrar/i }).last().click();
  await p.locator("#login-user").fill("demo");
  await p.locator("#login-pass").fill("demo");
  await p.locator(".login-btn").click();
  await p.waitForSelector(".vx-overview");
  comprobar(!errores.length, `acciones: ${errores.slice(0, 3).join(" | ")}`);
  await ctx.close();
}

const resultado = await Promise.allSettled([
  recorrido("escritorio-oscuro-es", {}),
  recorrido("escritorio-claro-en", { tema: "light", idioma: "en" }),
  recorrido("movil-oscuro-en", { ancho: 390, alto: 844, idioma: "en" }),
  recorrido("movil-claro-es", { ancho: 390, alto: 844, tema: "light" }),
  acciones(),
]);
for (const r of resultado) if (r.status === "rejected") fallos.push(String(r.reason));
await navegador.close();
servidor.close();
console.log(`${hechas - fallos.length} de ${hechas} comprobaciones correctas.`);
for (const f of fallos) console.log("  ·", f);
process.exit(fallos.length ? 1 : 0);
