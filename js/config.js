/**
 * ============================================================================
 * CONFIGURACIÓN GENERAL DE LA APLICACIÓN — SALÓN UNTER EL BOLSÓN
 * ============================================================================
 */

export const APP_CONFIG = {
  // Datos visibles del gremio y salón (usados en app.js, public-view.js y admin-view.js)
  nombreGremio: "UnTER El Bolsón",
  nombreSalon: "Salón UnTER El Bolsón",
  direccionSalon: "Sede Central — Consultar llave con Comisión",
  descripcionPublica:
    "Consultá días disponibles y solicitá turno para eventos familiares o talleres.",

  // WhatsApp de la comisión (solo dígitos: código país 54 + 9 + área + número, sin + ni espacios)
  whatsappComision: "5492994605605",

  // Rango horario habilitado del salón (formato 24h, pasos de 30 min)
  horarioApertura: 8,   // 08:00 hs
  horarioCierre: 24,    // 00:00 hs (medianoche)
  duracionMinimaMinutos: 60,

  // Correo por defecto en el login de Comisión (debe existir en Firebase Authentication -> Users)
  emailComisionPorDefecto: "marcos21socram94@gmail.com",

  // Clave de respaldo solo para Modo Demo Local (cuando Firebase no está activo)
  claveDemoComision: "LAcomision2026",

  // Lista inicial de referencia (se administra luego desde la pestaña "Integrantes" del panel)
  comisionInicial: [
    { nombre: "Secretaría General", telefono: "5492994605605", rol: "Comisión" },
    { nombre: "Secretaría de Acción Social", telefono: "", rol: "Comisión" }
  ]
};

/**
 * Credenciales reales del proyecto "salon-unter" en Firebase Console
 */
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDzmHzIo4id2YLOq66SUbdjK7aRkPAyDg8",
  authDomain: "salon-unter.firebaseapp.com",
  projectId: "salon-unter",
  storageBucket: "salon-unter.firebasestorage.app",
  messagingSenderId: "33678734303",
  appId: "1:33678734303:web:c1c75d0dfdfcba4528ca6a"
};

/**
 * Clave pública (Site Key) de Google reCAPTCHA v3 para Firebase App Check.
 * Pegala aquí desde Google reCAPTCHA / Firebase Console -> App Check para proteger
 * Firestore y Authentication contra bots sin requerir plan Blaze.
 * Mientras conserve "PEGAR_AQUI", la app funciona sin inicializar App Check.
 */
export const APP_CHECK_SITE_KEY = "6LcutEquAAAAAClWufc_59D05tc4C1Clxc4ZGFe-";

/**
 * Verifica que la Site Key de App Check esté configurada y sin placeholders.
 */
export function isAppCheckConfigured() {
  const key = String(APP_CHECK_SITE_KEY || "").trim();
  return key.length > 0 && !key.includes("PEGAR_AQUI");
}

/**
 * Verifica que las credenciales obligatorias de Firebase estén completas y sin placeholders.
 */
export function isFirebaseConfigured() {
  if (!FIREBASE_CONFIG || typeof FIREBASE_CONFIG !== "object") return false;

  const apiKey = String(FIREBASE_CONFIG.apiKey || "").trim();
  const authDomain = String(FIREBASE_CONFIG.authDomain || "").trim();
  const projectId = String(FIREBASE_CONFIG.projectId || "").trim();
  const appId = String(FIREBASE_CONFIG.appId || "").trim();

  return (
    apiKey.length > 0 &&
    !apiKey.includes("PEGAR_AQUI") &&
    authDomain.length > 0 &&
    projectId.length > 0 &&
    !projectId.includes("TU_PROYECTO") &&
    appId.length > 0
  );
}