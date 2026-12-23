import "./fonts";
import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import { Provider } from "react-redux";
import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { store } from "./store";
import { ensureFreshClientStorage } from "./lib/clientStorage";
import AppCore from "./ui/AppCore";

const ExecutiveReport = lazy(() => import("./ui/ExecutiveReport"));

ensureFreshClientStorage();

const theme = createTheme({
  palette: { mode: "dark" },
});

// Demo pública (npm run build:demo): datos de ejemplo dentro de la página, sin servidor.
// En la compilación normal la condición es constante y este código no llega al paquete.
if (import.meta.env.VITE_DEMO === "1") await (await import("./demo")).instalarDemo();
// Con `base` relativa (instalación normal) la consola vive en la raíz del dominio
const basename = import.meta.env.BASE_URL.startsWith("/") ? import.meta.env.BASE_URL : "/";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter basename={basename}>
          <Routes>
            <Route path="/" element={<AppCore />} />
            <Route path="/activar" element={<AppCore />} />
            <Route path="/executive-report" element={<Suspense fallback={null}><ExecutiveReport /></Suspense>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ThemeProvider>
    </Provider>
  </React.StrictMode>,
);
