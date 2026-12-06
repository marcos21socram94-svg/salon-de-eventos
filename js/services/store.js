/**
 * Fachada unificada de datos:
 * - Si `js/config.js` tiene credenciales reales de Firebase, carga el adaptador Firebase.
 * - Caso contrario, inicia en Modo Demo Local para probar toda la app sin configurar nada.
 */

import { isFirebaseConfigured } from "../config.js";
import { createDemoStore } from "./demo-store.js";

let storeInstance = null;

export async function getStore() {
  if (storeInstance) return storeInstance;

  if (isFirebaseConfigured()) {
    const { createFirebaseStore } = await import("./firebase-store.js");
    storeInstance = createFirebaseStore();
  } else {
    storeInstance = createDemoStore();
  }

  return storeInstance;
}
