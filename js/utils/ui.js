/**
 * Utilidades de interfaz (UI): escape XSS, notificaciones Toast,
 * diálogo de confirmación propio (compatible con navegador interno de Facebook)
 * y generador de enlaces WhatsApp con normalización de números argentinos.
 */

import { formatFechaHumana, formatHoraVisible } from "./dates.js";

/**
 * Escapa texto para evitar inyección HTML/XSS en plantillas dinámicas.
 */
export function escapeHTML(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Limpia un número telefónico dejándolo solo con dígitos.
 */
export function limpiarTelefono(tel) {
  return String(tel || "").replace(/\D+/g, "");
}

/**
 * Normaliza teléfonos argentinos para `wa.me` (ej. "1136936785", "02944551234" o "+541158162314" -> "549...").
 */
export function normalizarTelefonoWhatsApp(tel) {
  let digits = limpiarTelefono(tel);
  if (!digits) return "";

  // Quitar 0 inicial de discado nacional (ej: 02944... -> 2944...)
  if (digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  // Número argentino local de 10 dígitos (código de área + número sin 15) -> anteponer 549
  if (digits.length === 10) {
    return `549${digits}`;
  }

  // Número con +54 sin el 9 móvil (12 dígitos: 54 + 10 dígitos) -> insertar el 9
  if (digits.length === 12 && digits.startsWith("54") && !digits.startsWith("549")) {
    return `549${digits.slice(2)}`;
  }

  return digits;
}

/**
 * Construye una URL segura de WhatsApp compatible con Facebook In-App Browser.
 */
export function buildWhatsAppURL(numero, mensaje) {
  const digits = normalizarTelefonoWhatsApp(numero);
  if (!digits) return "#";
  return `https://wa.me/${digits}?text=${encodeURIComponent(mensaje)}`;
}

/**
 * Mensaje pre-armado para que un afiliado/vecino avise a la comisión de su solicitud.
 */
export function buildMensajeSolicitudComision(reserva, nombreSalon) {
  const tipo = reserva.tipoUso === "taller" ? "Taller / Actividad" : "Evento privado";
  return [
    `Hola Comisión! Acabo de solicitar turno para el ${nombreSalon}:`,
    `• Fecha: ${formatFechaHumana(reserva.fecha, true)}`,
    `• Horario: ${formatHoraVisible(reserva.horaInicio)} a ${formatHoraVisible(reserva.horaFin)} hs`,
    `• Uso: ${tipo}`,
    `• Actividad: ${reserva.descripcion}`,
    `• Responsable: ${reserva.responsableNombre} (${reserva.relacionGremio})`,
    `Quedo a la espera de la confirmación. ¡Gracias!`
  ].join("\n");
}

/**
 * Mensaje pre-armado para que la comisión avise al solicitante que su reserva fue confirmada.
 */
export function buildMensajeConfirmacionCliente(reserva, nombreSalon) {
  return [
    `Hola ${reserva.responsableNombre}! Te confirmamos tu reserva en el ${nombreSalon}:`,
    `• Fecha: ${formatFechaHumana(reserva.fecha, true)}`,
    `• Horario: ${formatHoraVisible(reserva.horaInicio)} a ${formatHoraVisible(reserva.horaFin)} hs`,
    `• Encargado de salón (llave y apertura): ${reserva.encargadoNombre}`,
    `Cualquier cambio avisanos con anticipación. ¡Saludos!`
  ].join("\n");
}

/**
 * Muestra una notificación Toast no bloqueante.
 * @param {string} message
 * @param {'info'|'success'|'warning'|'error'} type
 * @param {number} duration
 */
export function showToast(message, type = "info", duration = 3600) {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast toast--${type}`;
  toast.setAttribute("role", "status");
  toast.textContent = message;

  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("is-visible"));

  setTimeout(() => {
    toast.classList.remove("is-visible");
    setTimeout(() => toast.remove(), 260);
  }, duration);
}

/**
 * Abre un modal por su elemento o ID y gestiona el bloqueo de scroll.
 */
export function openModal(modalOrId) {
  const el = typeof modalOrId === "string" ? document.getElementById(modalOrId) : modalOrId;
  if (!el) return;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add("is-open"));
  document.body.classList.add("modal-open");
}

/**
 * Cierra un modal por su elemento o ID.
 */
export function closeModal(modalOrId) {
  const el = typeof modalOrId === "string" ? document.getElementById(modalOrId) : modalOrId;
  if (!el) return;
  el.classList.remove("is-open");
  setTimeout(() => {
    el.hidden = true;
    const anyOpen = document.querySelector(".modal-backdrop.is-open");
    if (!anyOpen) document.body.classList.remove("modal-open");
  }, 180);
}

/**
 * Diálogo de confirmación accesible propio (evita window.confirm() que falla en Facebook IAB).
 * Devuelve Promise<{ confirmed: boolean, inputValue: string }>
 */
export function confirmDialog({
  title = "Confirmar acción",
  message = "",
  confirmText = "Confirmar",
  cancelText = "Cancelar",
  danger = false,
  showInput = false,
  inputLabel = "",
  inputPlaceholder = ""
}) {
  return new Promise((resolve) => {
    const modal = document.getElementById("modal-confirm");
    const titleEl = document.getElementById("confirm-title");
    const msgEl = document.getElementById("confirm-message");
    const inputWrap = document.getElementById("confirm-input-wrap");
    const inputLabelEl = document.getElementById("confirm-input-label");
    const inputEl = document.getElementById("confirm-input");
    const btnCancel = document.getElementById("confirm-cancel-btn");
    const btnOk = document.getElementById("confirm-ok-btn");

    titleEl.textContent = title;
    msgEl.textContent = message;
    btnCancel.textContent = cancelText;
    btnOk.textContent = confirmText;
    btnOk.className = danger ? "btn btn--danger" : "btn btn--primary";

    if (showInput) {
      inputWrap.hidden = false;
      inputLabelEl.textContent = inputLabel;
      inputEl.placeholder = inputPlaceholder;
      inputEl.value = "";
    } else {
      inputWrap.hidden = true;
      inputEl.value = "";
    }

    const cleanup = (confirmed) => {
      btnCancel.removeEventListener("click", onCancel);
      btnOk.removeEventListener("click", onOk);
      modal.removeEventListener("click", onBackdrop);
      closeModal(modal);
      resolve({ confirmed, inputValue: inputEl.value.trim() });
    };

    const onCancel = () => cleanup(false);
    const onOk = () => cleanup(true);
    const onBackdrop = (e) => {
      if (e.target === modal) cleanup(false);
    };

    btnCancel.addEventListener("click", onCancel);
    btnOk.addEventListener("click", onOk);
    modal.addEventListener("click", onBackdrop);

    openModal(modal);
    if (showInput) {
      setTimeout(() => inputEl.focus(), 120);
    }
  });
}

/**
 * Calcula la etiqueta pública segura (sin exponer datos personales) para mostrar en el calendario.
 */
export function computeEtiquetaPublica({ tipoUso, tituloPublico, mostrarTituloPublico, estado }) {
  if (tipoUso === "taller") {
    const limpio = String(tituloPublico || "").trim();
    if (mostrarTituloPublico && limpio) {
      return limpio.slice(0, 70);
    }
    return estado === "confirmado" ? "Taller / Actividad" : "Solicitud de taller";
  }
  return estado === "confirmado" ? "Ocupado" : "Pendiente de confirmación";
}