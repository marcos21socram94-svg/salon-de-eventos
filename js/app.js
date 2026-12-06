/**
 * Punto de entrada principal de la PWA — Salón de Eventos del Gremio.
 * Coordina la vista pública, el acceso protegido de la comisión, las suscripciones
 * en tiempo real y el registro del Service Worker.
 */

import { APP_CONFIG } from "./config.js";
import { getStore } from "./services/store.js";
import { createPublicView } from "./views/public-view.js";
import { createAdminView } from "./views/admin-view.js";
import { showToast, openModal, closeModal } from "./utils/ui.js";

async function initApp() {
  // Personalizar textos institucionales desde config.js
  document.title = APP_CONFIG.nombreSalon;
  document.getElementById("brand-salon-name").textContent = APP_CONFIG.nombreSalon;
  document.getElementById("brand-gremio-sub").textContent =
    `${APP_CONFIG.nombreGremio} · ${APP_CONFIG.direccionSalon}`;
  document.getElementById("pub-hero-desc").textContent = APP_CONFIG.descripcionPublica;

  const store = await getStore();

  // Mostrar aviso discreto si está corriendo en Modo Demo Local (sin credenciales Firebase)
  const demoBanner = document.getElementById("demo-mode-banner");
  const demoHint = document.getElementById("login-demo-hint");
  if (store.mode === "demo") {
    demoBanner.hidden = false;
    demoHint.hidden = false;
    demoHint.innerHTML = `<strong>Modo Demo activo:</strong> ingresá con la clave <code>${APP_CONFIG.claveDemoComision}</code> para probar el Panel de la Comisión.`;
  } else {
    demoBanner.hidden = true;
    demoHint.hidden = true;
  }

  const publicSection = document.getElementById("view-public");
  const adminSection = document.getElementById("view-admin");
  const btnAccessComision = document.getElementById("btn-access-comision");
  const btnBackPublic = document.getElementById("btn-back-public");
  const btnLogout = document.getElementById("btn-logout-comision");
  const adminUserEmail = document.getElementById("admin-user-email");

  // Modal de login Comisión
  const modalLogin = document.getElementById("modal-login");
  const formLogin = document.getElementById("form-login");
  const loginEmailWrap = document.getElementById("login-email-wrap");
  const loginEmailInput = document.getElementById("login-email");
  const loginPasswordInput = document.getElementById("login-password");
  const btnToggleEmail = document.getElementById("btn-toggle-login-email");
  const loginError = document.getElementById("login-error");
  const btnLoginSubmit = document.getElementById("login-submit-btn");

  const publicView = createPublicView({ store });
  const adminView = createAdminView({ store });

  let currentUser = null;
  let currentScreen = "public"; // 'public' | 'admin'
  let unsubReservas = null;
  let unsubMiembros = null;

  // 1. Suscripción pública (SIEMPRE solo colección `disponibilidad`, sin datos privados)
  store.subscribeDisponibilidadPublica(
    (items) => publicView.setDisponibilidad(items),
    () => showToast("Error de conexión al cargar la disponibilidad.", "error")
  );

  function stopAdminSubscriptions() {
    if (unsubReservas) {
      unsubReservas();
      unsubReservas = null;
    }
    if (unsubMiembros) {
      unsubMiembros();
      unsubMiembros = null;
    }
  }

  function startAdminSubscriptions() {
    stopAdminSubscriptions();
    unsubReservas = store.subscribeReservasPrivadas(
      (items) => adminView.setReservas(items),
      () => showToast("Sin permisos para leer reservas privadas. Revisá las Firestore Rules.", "error", 5000)
    );
    unsubMiembros = store.subscribeMiembrosComision(
      (items) => adminView.setMiembros(items),
      () => showToast("Error al leer integrantes de comisión.", "error")
    );
  }

  function showScreen(screen) {
    currentScreen = screen;
    const isAdmin = screen === "admin" && Boolean(currentUser);
    publicSection.hidden = isAdmin;
    adminSection.hidden = !isAdmin;
    btnAccessComision.textContent = isAdmin
      ? "Vista Pública"
      : currentUser
        ? "Panel Comisión"
        : "Acceso Comisión";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // 2. Escuchar estado de sesión de la Comisión
  store.onAuthChange((user) => {
    currentUser = user;
    if (user) {
      adminUserEmail.textContent = user.email || "Comisión";
      startAdminSubscriptions();
      btnAccessComision.textContent =
        currentScreen === "admin" ? "Vista Pública" : "Panel Comisión";
    } else {
      stopAdminSubscriptions();
      showScreen("public");
    }
  });

  // 3. Botón discreto en la esquina superior derecha
  btnAccessComision.addEventListener("click", () => {
    if (currentUser) {
      showScreen(currentScreen === "admin" ? "public" : "admin");
      return;
    }

    // Abrir modal de acceso protegido
    loginError.hidden = true;
    formLogin.reset();

    if (APP_CONFIG.emailComisionPorDefecto) {
      loginEmailInput.value = APP_CONFIG.emailComisionPorDefecto;
      loginEmailWrap.hidden = true;
      btnToggleEmail.hidden = false;
      btnToggleEmail.textContent = "Ingresar con otro correo individual";
    } else {
      loginEmailWrap.hidden = false;
      btnToggleEmail.hidden = true;
    }

    openModal(modalLogin);
    setTimeout(() => loginPasswordInput.focus(), 140);
  });

  btnToggleEmail.addEventListener("click", () => {
    const showing = !loginEmailWrap.hidden;
    loginEmailWrap.hidden = showing;
    if (!showing) {
      loginEmailInput.focus();
      btnToggleEmail.textContent = "Usar cuenta compartida de la Comisión";
    } else {
      loginEmailInput.value = APP_CONFIG.emailComisionPorDefecto;
      btnToggleEmail.textContent = "Ingresar con otro correo individual";
    }
  });

  formLogin.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    const email = loginEmailInput.value.trim() || APP_CONFIG.emailComisionPorDefecto;
    const password = loginPasswordInput.value;

    if (!email || !password) {
      loginError.hidden = false;
      loginError.textContent = "Ingresá las credenciales de la Comisión.";
      return;
    }

    btnLoginSubmit.disabled = true;
    btnLoginSubmit.textContent = "Verificando...";
    try {
      await store.loginComision(email, password);
      closeModal(modalLogin);
      showScreen("admin");
      showToast("Bienvenido al Panel de la Comisión.", "success");
    } catch (err) {
      loginError.hidden = false;
      loginError.textContent = err.message || "Error de autenticación.";
    } finally {
      btnLoginSubmit.disabled = false;
      btnLoginSubmit.textContent = "Ingresar al Panel";
    }
  });

  modalLogin.addEventListener("click", (e) => {
    if (e.target === modalLogin || e.target.closest("[data-close-modal]")) {
      closeModal(modalLogin);
    }
  });

  btnBackPublic.addEventListener("click", () => showScreen("public"));

  btnLogout.addEventListener("click", async () => {
    await store.logoutComision();
    showToast("Sesión de Comisión cerrada.", "info");
  });

  // 4. Registrar Service Worker para experiencia PWA instalable
  if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Fallo silencioso en WebViews que restringen Service Workers
    });
  }
}

document.addEventListener("DOMContentLoaded", initApp);
