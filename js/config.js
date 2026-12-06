/**
 * ============================================================================
 * CONFIGURACIÓN GENERAL DE LA APLICACIÓN — SALÓN DE EVENTOS DEL GREMIO
 * ============================================================================
 * Editá este archivo con los datos de tu gremio y tus credenciales de Firebase.
 *
 * IMPORTANTE:
 * Mientras `apiKey` sea "PEGAR_AQUI_TU_API_KEY", la app funcionará en
 * MODO DEMO LOCAL (sin conexión a internet) para que puedas probar todas las
 * pantallas, calendario, solicitudes, aprobaciones y cambio de encargado.
 * Apenas pegues tus credenciales reales de Firebase, se conectará en vivo.
 */

export const APP_CONFIG = {
  // Datos visibles del gremio y salón
  nombreGremio: "UnTER El Bolsón",
  nombreSalon: "Salón de Eventos del Gremio",
  direccionSalon: "Sede Central — Consultar llave con Comisión",
  descripcionPublica:
    "Consultá días disponibles y solicitá turno para eventos familiares o talleres.",

  // WhatsApp de la comisión (solo dígitos, con código de país y área, sin + ni espacios)
  // Ejemplo Argentina: "5491112345678"
  whatsappComision: "5492944598230",

  // Rango horario habilitado del salón (formato 24h, pasos de 30 min)
  horarioApertura: 8,   // 08:00
  horarioCierre: 24,    // 24:00 (00:00 medianoche)
  duracionMinimaMinutos: 60,

  // Email compartido opcional para el login simplificado de la Comisión.
  // Si dejás un email aquí (ej: "comision@tugremio.org"), los miembros de la
  // comisión solo tendrán que escribir la clave compartida (aunque también
  // pueden tocar "Usar otro correo" si cada uno tiene su propio usuario).
  emailComisionPorDefecto: "comision@gremio.local",

  // Clave solo válida en MODO DEMO LOCAL (cuando Firebase aún no está configurado)
  claveDemoComision: "LAcomision2026",

  // Lista precargada inicial de miembros de la comisión (para carga rápida)
  comisionInicial: [
    { nombre: "María xx", telefono: "x", rol: "x" },
    { nombre: "Carlos xx", telefono: "x", rol: "x" },
    { nombre: "Laura xx", telefono: "x", rol: "x x" },
    { nombre: "Jorge xx", telefono: "x", rol: "x x" }
  ]
};

/**
 * Credenciales de tu proyecto en Firebase Console:
 * 1. Entrá a https://console.firebase.google.com/
 * 2. Creá un proyecto (Plan Spark - Gratis)
 * 3. Agregá una App Web (</>) y copiá el objeto `firebaseConfig` aquí abajo.
 */
export const FIREBASE_CONFIG = {
  apiKey: "PEGAR_AQUI_TU_API_KEY",
  authDomain: "TU_PROYECTO.firebaseapp.com",
  projectId: "TU_PROYECTO",
  storageBucket: "TU_PROYECTO.firebasestorage.app",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000000000"
};

/**
 * Detecta automáticamente si las credenciales de Firebase ya fueron cargadas.
 */
export function isFirebaseConfigured() {
  return (
    Boolean(FIREBASE_CONFIG.apiKey) &&
    FIREBASE_CONFIG.apiKey !== "PEGAR_AQUI_TU_API_KEY" &&
    Boolean(FIREBASE_CONFIG.projectId) &&
    FIREBASE_CONFIG.projectId !== "TU_PROYECTO"
  );
}
