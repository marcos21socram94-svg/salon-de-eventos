/**
 * PANEL DE LA COMISIÓN (Acceso protegido con credenciales).
 * - Pestaña 1: Pedidos PENDIENTES -> exige seleccionar Encargado de Salón + valida superposición.
 * - Pestaña 2: Calendario Interno Completo -> muestra datos del cliente, llave destacada y
 *   REASIGNACIÓN FLEXIBLE de encargado con un solo clic + carga directa de reserva.
 * - Pestaña 3: Gestión de Integrantes de la Comisión habilitados para abrir y cerrar el salón.
 */

import { APP_CONFIG } from "../config.js";
import {
  MESES_ES,
  DIAS_SEMANA_CORTOS,
  getHoyISO,
  parseDateISO,
  formatFechaHumana,
  formatHoraVisible,
  generarOpcionesHorario,
  timeToMinutes,
  buscarConflictos,
  construirGrillaMes
} from "../utils/dates.js";
import {
  escapeHTML,
  buildWhatsAppURL,
  buildMensajeConfirmacionCliente,
  showToast,
  confirmDialog,
  openModal,
  closeModal
} from "../utils/ui.js";

export function createAdminView({ store }) {
  const initialHoy = getHoyISO();
  const hoyDate = parseDateISO(initialHoy);

  const state = {
    reservas: [],
    miembros: [],
    activeTab: "pendientes", // 'pendientes' | 'calendario' | 'integrantes'
    viewYear: hoyDate.getFullYear(),
    viewMonth: hoyDate.getMonth(),
    selectedDate: null, // null = ver próximos confirmados; 'YYYY-MM-DD' = filtrar ese día
    filtroEstado: "proximos", // 'proximos' | 'todos_confirmados' | 'historial'
    filtroEncargadoId: "todos",
    ultimaConfirmada: null
  };

  const els = {
    pendingCountBadge: document.getElementById("admin-pending-badge"),
    confirmedCountStat: document.getElementById("admin-stat-confirmed"),
    pendingCountStat: document.getElementById("admin-stat-pending"),
    membersCountStat: document.getElementById("admin-stat-members"),

    tabButtons: document.querySelectorAll("[data-admin-tab]"),
    tabPendientes: document.getElementById("admin-tab-pendientes"),
    tabCalendario: document.getElementById("admin-tab-calendario"),
    tabIntegrantes: document.getElementById("admin-tab-integrantes"),

    // Banner rápido post-confirmación para avisar al solicitante por WhatsApp
    waNotifyBanner: document.getElementById("admin-wa-notify"),

    // Pendientes
    pendingList: document.getElementById("admin-pending-list"),

    // Calendario interno
    monthLabel: document.getElementById("adm-month-label"),
    calendarGrid: document.getElementById("adm-calendar-grid"),
    btnPrevMonth: document.getElementById("adm-prev-month"),
    btnNextMonth: document.getElementById("adm-next-month"),
    btnClearDate: document.getElementById("adm-clear-date-btn"),
    filtroEstadoSelect: document.getElementById("adm-filter-estado"),
    filtroEncargadoSelect: document.getElementById("adm-filter-encargado"),
    internalTitle: document.getElementById("adm-internal-title"),
    internalList: document.getElementById("adm-internal-list"),
    btnNewDirect: document.getElementById("adm-new-direct-btn"),

    // Integrantes
    formMiembro: document.getElementById("form-miembro"),
    inputMiembroNombre: document.getElementById("miembro-nombre"),
    inputMiembroRol: document.getElementById("miembro-rol"),
    inputMiembroTel: document.getElementById("miembro-tel"),
    miembrosList: document.getElementById("admin-miembros-list"),

    // Modal reserva directa de comisión
    modalDirecta: document.getElementById("modal-reserva-directa"),
    formDirecta: document.getElementById("form-reserva-directa"),
    dirFecha: document.getElementById("dir-fecha"),
    dirInicio: document.getElementById("dir-hora-inicio"),
    dirFin: document.getElementById("dir-hora-fin"),
    dirTipo: document.getElementById("dir-tipo-uso"),
    dirTituloWrap: document.getElementById("dir-taller-extra"),
    dirTitulo: document.getElementById("dir-titulo-publico"),
    dirDescripcion: document.getElementById("dir-descripcion"),
    dirNombre: document.getElementById("dir-nombre"),
    dirRelacion: document.getElementById("dir-relacion"),
    dirTel: document.getElementById("dir-telefono"),
    dirEncargado: document.getElementById("dir-encargado"),
    dirAlert: document.getElementById("dir-overlap-alert"),
    dirSubmit: document.getElementById("dir-submit-btn")
  };

  function getMiembrosActivos() {
    return state.miembros.filter((m) => m.activo !== false);
  }

  function populateDirectTimeSelects() {
    const inicioOpts = generarOpcionesHorario(
      APP_CONFIG.horarioApertura,
      APP_CONFIG.horarioCierre,
      false
    );
    const finOpts = generarOpcionesHorario(
      APP_CONFIG.horarioApertura,
      APP_CONFIG.horarioCierre,
      true
    );
    els.dirInicio.innerHTML = inicioOpts
      .map((o) => `<option value="${o.value}">${o.label}</option>`)
      .join("");
    els.dirFin.innerHTML = finOpts
      .map((o) => `<option value="${o.value}">${o.label}</option>`)
      .join("");
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    els.tabButtons.forEach((btn) => {
      const active = btn.dataset.adminTab === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    els.tabPendientes.hidden = tabName !== "pendientes";
    els.tabCalendario.hidden = tabName !== "calendario";
    els.tabIntegrantes.hidden = tabName !== "integrantes";
  }

  function renderStats() {
    const hoy = getHoyISO();
    const pendientes = state.reservas.filter((r) => r.estado === "pendiente");
    const confirmadosProximos = state.reservas.filter(
      (r) => r.estado === "confirmado" && r.fecha >= hoy
    );
    const activos = getMiembrosActivos();

    els.pendingCountStat.textContent = String(pendientes.length);
    els.confirmedCountStat.textContent = String(confirmadosProximos.length);
    els.membersCountStat.textContent = String(activos.length);

    if (pendientes.length > 0) {
      els.pendingCountBadge.hidden = false;
      els.pendingCountBadge.textContent = String(pendientes.length);
    } else {
      els.pendingCountBadge.hidden = true;
    }
  }

  function renderWhatsAppNotifyBanner() {
    if (!state.ultimaConfirmada) {
      els.waNotifyBanner.hidden = true;
      return;
    }
    const r = state.ultimaConfirmada;
    const waUrl = buildWhatsAppURL(
      r.telefono,
      buildMensajeConfirmacionCliente(r, APP_CONFIG.nombreSalon)
    );
    els.waNotifyBanner.hidden = false;
    els.waNotifyBanner.innerHTML = `
      <div class="notify-banner__text">
        <strong>Reserva confirmada para ${escapeHTML(r.responsableNombre)}</strong>
        <span>${formatFechaHumana(r.fecha)} · ${formatHoraVisible(r.horaInicio)}–${formatHoraVisible(r.horaFin)} hs · Llave: ${escapeHTML(r.encargadoNombre)}</span>
      </div>
      <div class="notify-banner__actions">
        <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn btn--whatsapp btn--sm">
          Avisar por WhatsApp
        </a>
        <button type="button" class="btn btn--ghost btn--sm" data-dismiss-notify>Cerrar</button>
      </div>
    `;
  }

  // ===========================================================================
  // PESTAÑA 1: PENDIENTES DE APROBACIÓN
  // ===========================================================================

  function renderPendientes() {
    const pendientes = state.reservas.filter((r) => r.estado === "pendiente");
    const activos = getMiembrosActivos();

    if (pendientes.length === 0) {
      els.pendingList.innerHTML = `
        <div class="empty-card">
          <div class="empty-card__icon">✓</div>
          <h3>No hay pedidos pendientes</h3>
          <p>Todas las solicitudes del salón fueron revisadas.</p>
        </div>
      `;
      return;
    }

    const sinEncargadosWarning =
      activos.length === 0
        ? `<div class="inline-alert inline-alert--warning">
            Primero agregá integrantes en la pestaña <strong>Integrantes</strong> para poder asignar un Encargado de Salón al aprobar.
           </div>`
        : "";

    const cards = pendientes.map((r) => {
      const conflictos = buscarConflictos(state.reservas, r.fecha, r.horaInicio, r.horaFin, {
        soloEstado: "confirmado",
        excluirId: r.id
      });
      const tieneConflicto = conflictos.length > 0;

      const conflictHTML = tieneConflicto
        ? `<div class="inline-alert inline-alert--error">
            <strong>Conflicto horario detectado:</strong> se superpone con la reserva confirmada de
            <em>${escapeHTML(conflictos[0].responsableNombre)}</em>
            (${formatHoraVisible(conflictos[0].horaInicio)} a ${formatHoraVisible(conflictos[0].horaFin)} hs).
            No puede aprobarse en este horario.
          </div>`
        : "";

      const miembrosOptions = [
        `<option value="">-- Seleccionar Encargado de Salón (llave) --</option>`,
        ...activos.map(
          (m) =>
            `<option value="${escapeHTML(m.id)}">${escapeHTML(m.nombre)}${m.rol ? ` (${escapeHTML(m.rol)})` : ""}</option>`
        )
      ].join("");

      const waCliente = buildWhatsAppURL(
        r.telefono,
        `Hola ${r.responsableNombre}, te escribimos desde la Comisión del ${APP_CONFIG.nombreSalon} por tu solicitud del ${formatFechaHumana(r.fecha)} (${formatHoraVisible(r.horaInicio)} a ${formatHoraVisible(r.horaFin)} hs).`
      );

      const tipoLabel = r.tipoUso === "taller" ? "Taller / Actividad" : "Evento privado";

      return `
        <article class="request-card ${tieneConflicto ? "request-card--conflict" : ""}" data-reserva-id="${escapeHTML(r.id)}">
          <div class="request-card__top">
            <div>
              <div class="request-card__date">${escapeHTML(formatFechaHumana(r.fecha, true))}</div>
              <div class="request-card__time">
                ${formatHoraVisible(r.horaInicio)} a ${formatHoraVisible(r.horaFin)} hs · ${tipoLabel}
              </div>
            </div>
            <span class="badge badge--pending">Pendiente</span>
          </div>

          <div class="request-card__details">
            ${
              r.tipoUso === "taller" && r.tituloPublico
                ? `<div class="detail-line"><strong>Título público:</strong> ${escapeHTML(r.tituloPublico)}</div>`
                : ""
            }
            <div class="detail-line"><strong>Actividad:</strong> ${escapeHTML(r.descripcion)}</div>
            <div class="detail-line">
              <strong>Solicitante:</strong> ${escapeHTML(r.responsableNombre)}
              <span class="chip chip--neutral">${escapeHTML(r.relacionGremio)}</span>
            </div>
            <div class="detail-line">
              <strong>WhatsApp:</strong>
              <a class="link-whatsapp" href="${waCliente}" target="_blank" rel="noopener noreferrer">
                ${escapeHTML(r.telefono)} (Escribir ↗)
              </a>
            </div>
          </div>

          ${conflictHTML}

          <div class="request-card__approval">
            <label class="field-label" for="enc-${escapeHTML(r.id)}">
              Encargado de Salón (llave, verificación y cierre) *
            </label>
            <select
              id="enc-${escapeHTML(r.id)}"
              class="input-control"
              data-encargado-select="${escapeHTML(r.id)}"
              ${tieneConflicto || activos.length === 0 ? "disabled" : ""}
            >
              ${miembrosOptions}
            </select>

            <div class="request-card__actions">
              <button
                type="button"
                class="btn btn--success"
                data-action="confirmar"
                data-id="${escapeHTML(r.id)}"
                ${tieneConflicto || activos.length === 0 ? "disabled" : ""}
              >
                Confirmar reserva
              </button>
              <button
                type="button"
                class="btn btn--danger-outline"
                data-action="rechazar"
                data-id="${escapeHTML(r.id)}"
              >
                Rechazar
              </button>
            </div>
          </div>
        </article>
      `;
    });

    els.pendingList.innerHTML = sinEncargadosWarning + cards.join("");
  }

  // ===========================================================================
  // PESTAÑA 2: CALENDARIO INTERNO COMPLETO + REASIGNACIÓN EN 1 CLIC
  // ===========================================================================

  function renderFiltroEncargado() {
    const prev = state.filtroEncargadoId;
    const opts = [
      `<option value="todos">Todos los encargados</option>`,
      ...state.miembros.map(
        (m) => `<option value="${escapeHTML(m.id)}">${escapeHTML(m.nombre)}</option>`
      )
    ];
    els.filtroEncargadoSelect.innerHTML = opts.join("");
    els.filtroEncargadoSelect.value =
      prev === "todos" || state.miembros.some((m) => m.id === prev) ? prev : "todos";
  }

  function renderInternalCalendar() {
    const hoy = getHoyISO();
    els.monthLabel.textContent = `${MESES_ES[state.viewMonth]} ${state.viewYear}`;
    const celdas = construirGrillaMes(state.viewYear, state.viewMonth);

    const headerHTML = DIAS_SEMANA_CORTOS.map(
      (d) => `<div class="cal-weekday" aria-hidden="true">${d}</div>`
    ).join("");

    const daysHTML = celdas
      .map((cell) => {
        if (cell.empty) {
          return `<div class="cal-day cal-day--empty" aria-hidden="true"></div>`;
        }
        const delDia = state.reservas.filter(
          (r) => r.fecha === cell.iso && (r.estado === "confirmado" || r.estado === "pendiente")
        );
        const confirmados = delDia.filter((r) => r.estado === "confirmado");
        const pendientes = delDia.filter((r) => r.estado === "pendiente");

        const isToday = cell.iso === hoy;
        const isSelected = cell.iso === state.selectedDate;
        const classes = [
          "cal-day",
          confirmados.length > 0 ? "cal-day--parcial" : pendientes.length > 0 ? "cal-day--pendiente" : "cal-day--libre",
          isToday ? "cal-day--today" : "",
          isSelected ? "cal-day--selected" : ""
        ]
          .filter(Boolean)
          .join(" ");

        const dots = [];
        if (confirmados.length > 0) {
          dots.push(`<span class="dot dot--confirmed" title="${confirmados.length} confirmado(s)"></span>`);
        }
        if (pendientes.length > 0) {
          dots.push(`<span class="dot dot--pending" title="${pendientes.length} pendiente(s)"></span>`);
        }

        return `
          <button
            type="button"
            class="${classes}"
            data-adm-date="${cell.iso}"
            aria-pressed="${isSelected}"
          >
            <span class="cal-day__num">${cell.day}</span>
            <span class="cal-day__dots">${dots.join("")}</span>
          </button>
        `;
      })
      .join("");

    els.calendarGrid.innerHTML = headerHTML + daysHTML;
  }

  function renderInternalList() {
    const hoy = getHoyISO();
    let lista = [...state.reservas];

    if (state.selectedDate) {
      lista = lista.filter((r) => r.fecha === state.selectedDate);
      els.internalTitle.textContent = `Agenda interna: ${formatFechaHumana(state.selectedDate, true)}`;
      els.btnClearDate.hidden = false;
    } else {
      els.btnClearDate.hidden = true;
      if (state.filtroEstado === "proximos") {
        lista = lista.filter((r) => r.estado === "confirmado" && r.fecha >= hoy);
        els.internalTitle.textContent = "Próximos eventos confirmados";
      } else if (state.filtroEstado === "todos_confirmados") {
        lista = lista.filter((r) => r.estado === "confirmado");
        els.internalTitle.textContent = "Todos los eventos confirmados";
      } else {
        lista = lista.filter((r) => r.estado === "rechazado" || r.estado === "cancelado");
        els.internalTitle.textContent = "Historial de rechazados y cancelados";
      }
    }

    if (state.filtroEncargadoId !== "todos") {
      lista = lista.filter((r) => r.encargadoId === state.filtroEncargadoId);
    }

    if (lista.length === 0) {
      els.internalList.innerHTML = `
        <div class="empty-card">
          <p>No hay eventos para los filtros seleccionados.</p>
        </div>
      `;
      return;
    }

    const activos = getMiembrosActivos();

    els.internalList.innerHTML = lista
      .map((r) => {
        const isConfirmado = r.estado === "confirmado";
        const isPendiente = r.estado === "pendiente";

        const badgeMap = {
          confirmado: `<span class="badge badge--confirmed">Confirmado</span>`,
          pendiente: `<span class="badge badge--pending">Pendiente</span>`,
          rechazado: `<span class="badge badge--muted">Rechazado</span>`,
          cancelado: `<span class="badge badge--muted">Cancelado</span>`
        };

        const waUrl = buildWhatsAppURL(
          r.telefono,
          isConfirmado
            ? buildMensajeConfirmacionCliente(r, APP_CONFIG.nombreSalon)
            : `Hola ${r.responsableNombre}, te escribimos desde la Comisión del ${APP_CONFIG.nombreSalon}.`
        );

        // Opciones para reasignación flexible en 1 clic
        let keyholderBlock = "";
        if (isConfirmado) {
          const encargadoActualInactivo =
            r.encargadoId && !activos.some((m) => m.id === r.encargadoId);
          const opcionesEncargado = [
            ...(encargadoActualInactivo
              ? [
                  `<option value="${escapeHTML(r.encargadoId)}" selected>${escapeHTML(r.encargadoNombre)} (inactivo)</option>`
                ]
              : []),
            ...activos.map(
              (m) =>
                `<option value="${escapeHTML(m.id)}" ${m.id === r.encargadoId ? "selected" : ""}>${escapeHTML(m.nombre)}</option>`
            )
          ].join("");

          keyholderBlock = `
            <div class="keyholder-box">
              <div class="keyholder-box__current">
                <span class="keyholder-icon" aria-hidden="true">🔑</span>
                <div>
                  <span class="keyholder-label">Encargado de llave ese día</span>
                  <strong class="keyholder-name">${escapeHTML(r.encargadoNombre || "Sin asignar")}</strong>
                </div>
              </div>
              <div class="keyholder-box__reassign">
                <label class="sr-only" for="reassign-${escapeHTML(r.id)}">Reasignar encargado</label>
                <select
                  id="reassign-${escapeHTML(r.id)}"
                  class="input-control input-control--sm"
                  data-action="reasignar"
                  data-id="${escapeHTML(r.id)}"
                  title="Cambiar encargado al instante"
                >
                  ${opcionesEncargado}
                </select>
              </div>
            </div>
          `;
        } else if (r.motivoCancelacion) {
          keyholderBlock = `<div class="detail-line detail-line--muted"><strong>Motivo:</strong> ${escapeHTML(r.motivoCancelacion)}</div>`;
        }

        const footerActions = isConfirmado
          ? `
            <div class="internal-card__actions">
              <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn btn--whatsapp btn--sm">
                WhatsApp cliente
              </a>
              <button type="button" class="btn btn--danger-outline btn--sm" data-action="cancelar" data-id="${escapeHTML(r.id)}">
                Cancelar evento
              </button>
            </div>
          `
          : isPendiente
            ? `
              <div class="internal-card__actions">
                <button type="button" class="btn btn--primary btn--sm" data-action="ir-pendientes">
                  Revisar en Pendientes →
                </button>
              </div>
            `
            : "";

        return `
          <article class="internal-card internal-card--${escapeHTML(r.estado)}">
            <div class="internal-card__header">
              <div>
                <div class="internal-card__date">${escapeHTML(formatFechaHumana(r.fecha, true))}</div>
                <div class="internal-card__time">
                  ${formatHoraVisible(r.horaInicio)} – ${formatHoraVisible(r.horaFin)} hs ·
                  ${r.tipoUso === "taller" ? "Taller / Actividad" : "Evento privado"}
                </div>
              </div>
              ${badgeMap[r.estado] || ""}
            </div>

            ${keyholderBlock}

            <div class="internal-card__body">
              ${
                r.tipoUso === "taller" && r.tituloPublico
                  ? `<div class="detail-line"><strong>Título público:</strong> ${escapeHTML(r.tituloPublico)}</div>`
                  : ""
              }
              <div class="detail-line"><strong>Descripción:</strong> ${escapeHTML(r.descripcion)}</div>
              <div class="detail-line">
                <strong>Cliente:</strong> ${escapeHTML(r.responsableNombre)}
                <span class="chip chip--neutral">${escapeHTML(r.relacionGremio)}</span>
                · <span class="tel-text">${escapeHTML(r.telefono)}</span>
              </div>
            </div>

            ${footerActions}
          </article>
        `;
      })
      .join("");
  }

  // ===========================================================================
  // PESTAÑA 3: INTEGRANTES DE LA COMISIÓN
  // ===========================================================================

  function renderMiembros() {
    const hoy = getHoyISO();
    if (state.miembros.length === 0) {
      els.miembrosList.innerHTML = `
        <div class="empty-card">
          <h3>Sin integrantes cargados</h3>
          <p>Agregá los miembros de la comisión habilitados para abrir y cerrar el salón.</p>
          <button type="button" class="btn btn--secondary" data-action="cargar-iniciales">
            Cargar lista inicial de ejemplo
          </button>
        </div>
      `;
      return;
    }

    els.miembrosList.innerHTML = state.miembros
      .map((m) => {
        const activo = m.activo !== false;
        const eventosAsignados = state.reservas.filter(
          (r) => r.estado === "confirmado" && r.fecha >= hoy && r.encargadoId === m.id
        ).length;

        return `
          <div class="member-card ${activo ? "" : "member-card--inactive"}">
            <div class="member-card__info">
              <div class="member-card__name">
                <strong>${escapeHTML(m.nombre)}</strong>
                ${m.rol ? `<span class="chip chip--neutral">${escapeHTML(m.rol)}</span>` : ""}
                <span class="badge ${activo ? "badge--available" : "badge--muted"}">
                  ${activo ? "Habilitado" : "Inactivo"}
                </span>
              </div>
              <div class="member-card__meta">
                ${m.telefono ? `Tel: ${escapeHTML(m.telefono)} · ` : ""}
                Próximas llaves asignadas: <strong>${eventosAsignados}</strong>
              </div>
            </div>
            <div class="member-card__actions">
              <button
                type="button"
                class="btn btn--ghost btn--sm"
                data-member-toggle="${escapeHTML(m.id)}"
                data-member-activo="${activo}"
              >
                ${activo ? "Pausar" : "Activar"}
              </button>
              <button
                type="button"
                class="btn btn--danger-outline btn--sm"
                data-member-delete="${escapeHTML(m.id)}"
                data-member-name="${escapeHTML(m.nombre)}"
              >
                Quitar
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // ===========================================================================
  // MODAL: NUEVA RESERVA DIRECTA DE COMISIÓN
  // ===========================================================================

  function openDirectBookingModal() {
    const hoy = getHoyISO();
    const activos = getMiembrosActivos();
    if (activos.length === 0) {
      showToast("Primero cargá al menos un integrante de la comisión.", "warning");
      switchTab("integrantes");
      return;
    }

    els.formDirecta.reset();
    els.dirFecha.min = hoy;
    els.dirFecha.value = state.selectedDate && state.selectedDate >= hoy ? state.selectedDate : hoy;
    els.dirInicio.value = "14:00";
    els.dirFin.value = "18:00";
    els.dirTipo.value = "privado";
    els.dirTituloWrap.hidden = true;

    els.dirEncargado.innerHTML = [
      `<option value="">-- Seleccionar Encargado de Salón --</option>`,
      ...activos.map(
        (m) => `<option value="${escapeHTML(m.id)}">${escapeHTML(m.nombre)}</option>`
      )
    ].join("");

    validateDirectBooking();
    openModal(els.modalDirecta);
  }

  function validateDirectBooking() {
    const hoy = getHoyISO();
    const fecha = els.dirFecha.value;
    const inicio = els.dirInicio.value;
    const fin = els.dirFin.value;
    const minInicio = timeToMinutes(inicio);
    const minFin = timeToMinutes(fin);

    if (!fecha || fecha < hoy) {
      els.dirAlert.hidden = false;
      els.dirAlert.className = "inline-alert inline-alert--error";
      els.dirAlert.textContent = "Seleccioná una fecha de hoy en adelante.";
      els.dirSubmit.disabled = true;
      return false;
    }

    if (minFin <= minInicio) {
      els.dirAlert.hidden = false;
      els.dirAlert.className = "inline-alert inline-alert--error";
      els.dirAlert.textContent = "La hora de finalización debe ser posterior a la hora de inicio.";
      els.dirSubmit.disabled = true;
      return false;
    }

    if (minFin - minInicio < APP_CONFIG.duracionMinimaMinutos) {
      els.dirAlert.hidden = false;
      els.dirAlert.className = "inline-alert inline-alert--error";
      els.dirAlert.textContent = `La duración mínima de reserva es de ${APP_CONFIG.duracionMinimaMinutos} minutos.`;
      els.dirSubmit.disabled = true;
      return false;
    }

    const choques = buscarConflictos(state.reservas, fecha, inicio, fin, {
      soloEstado: "confirmado"
    });
    if (choques.length > 0) {
      els.dirAlert.hidden = false;
      els.dirAlert.className = "inline-alert inline-alert--error";
      els.dirAlert.textContent = `Conflicto: ya hay una reserva confirmada de ${formatHoraVisible(choques[0].horaInicio)} a ${formatHoraVisible(choques[0].horaFin)} hs (${choques[0].responsableNombre}).`;
      els.dirSubmit.disabled = true;
      return false;
    }

    els.dirAlert.hidden = false;
    els.dirAlert.className = "inline-alert inline-alert--success";
    els.dirAlert.textContent = "Horario libre de conflictos confirmados.";
    els.dirSubmit.disabled = false;
    return true;
  }

  async function handleDirectSubmit(e) {
    e.preventDefault();
    if (!validateDirectBooking()) return;

    const encargadoId = els.dirEncargado.value;
    const encargado = state.miembros.find((m) => m.id === encargadoId);
    if (!encargado) {
      showToast("Seleccioná un Encargado de Salón.", "warning");
      return;
    }

    const payload = {
      fecha: els.dirFecha.value,
      horaInicio: els.dirInicio.value,
      horaFin: els.dirFin.value,
      tipoUso: els.dirTipo.value,
      tituloPublico: els.dirTipo.value === "taller" ? els.dirTitulo.value.trim() : "",
      mostrarTituloPublico: els.dirTipo.value === "taller",
      descripcion: els.dirDescripcion.value.trim(),
      responsableNombre: els.dirNombre.value.trim(),
      relacionGremio: els.dirRelacion.value,
      telefono: els.dirTel.value.trim()
    };

    els.dirSubmit.disabled = true;
    els.dirSubmit.textContent = "Guardando...";
    try {
      const creada = await store.crearReservaDirecta(payload, {
        id: encargado.id,
        nombre: encargado.nombre
      });
      state.ultimaConfirmada = creada;
      closeModal(els.modalDirecta);
      showToast(`Reserva confirmada. Llave asignada a ${encargado.nombre}.`, "success");
      renderWhatsAppNotifyBanner();
    } catch (err) {
      showToast(err.message || "Error al guardar la reserva.", "error", 4500);
    } finally {
      els.dirSubmit.disabled = false;
      els.dirSubmit.textContent = "Confirmar y agendar";
    }
  }

  // ===========================================================================
  // EVENTOS DEL PANEL DE COMISIÓN
  // ===========================================================================

  function bindEvents() {
    els.tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.adminTab));
    });

    els.waNotifyBanner.addEventListener("click", (e) => {
      if (e.target.closest("[data-dismiss-notify]")) {
        state.ultimaConfirmada = null;
        renderWhatsAppNotifyBanner();
      }
    });

    // Acciones sobre pedidos pendientes (Confirmar / Rechazar)
    els.pendingList.addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === "confirmar") {
        const select = els.pendingList.querySelector(`select[data-encargado-select="${id}"]`);
        const encargadoId = select ? select.value : "";
        const encargado = state.miembros.find((m) => m.id === encargadoId);
        if (!encargado) {
          showToast("Elegí qué integrante de la comisión será el Encargado de Salón.", "warning");
          if (select) select.focus();
          return;
        }

        btn.disabled = true;
        btn.textContent = "Confirmando...";
        try {
          const confirmada = await store.confirmarSolicitud(id, {
            id: encargado.id,
            nombre: encargado.nombre
          });
          state.ultimaConfirmada = confirmada;
          renderWhatsAppNotifyBanner();
          showToast(`Reserva confirmada. Encargado de llave: ${encargado.nombre}.`, "success");
        } catch (err) {
          showToast(err.message || "No se pudo confirmar la solicitud.", "error", 5000);
          btn.disabled = false;
          btn.textContent = "Confirmar reserva";
        }
      }

      if (action === "rechazar") {
        const res = await confirmDialog({
          title: "Rechazar solicitud",
          message: "El horario volverá a figurar como disponible en el calendario público.",
          confirmText: "Sí, rechazar",
          danger: true,
          showInput: true,
          inputLabel: "Motivo (opcional, uso interno)",
          inputPlaceholder: "Ej.: Superposición de horarios o mantenimiento"
        });
        if (!res.confirmed) return;

        try {
          await store.rechazarOCancelarReserva(id, "rechazado", res.inputValue);
          showToast("Solicitud rechazada y horario liberado.", "info");
        } catch (err) {
          showToast(err.message || "Error al rechazar la solicitud.", "error");
        }
      }
    });

    // Calendario interno
    els.btnPrevMonth.addEventListener("click", () => {
      if (state.viewMonth === 0) {
        state.viewMonth = 11;
        state.viewYear -= 1;
      } else {
        state.viewMonth -= 1;
      }
      renderInternalCalendar();
    });

    els.btnNextMonth.addEventListener("click", () => {
      if (state.viewMonth === 11) {
        state.viewMonth = 0;
        state.viewYear += 1;
      } else {
        state.viewMonth += 1;
      }
      renderInternalCalendar();
    });

    els.calendarGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-adm-date]");
      if (!btn) return;
      const clicked = btn.dataset.admDate;
      state.selectedDate = state.selectedDate === clicked ? null : clicked;
      renderInternalCalendar();
      renderInternalList();
    });

    els.btnClearDate.addEventListener("click", () => {
      state.selectedDate = null;
      renderInternalCalendar();
      renderInternalList();
    });

    els.filtroEstadoSelect.addEventListener("change", () => {
      state.selectedDate = null;
      state.filtroEstado = els.filtroEstadoSelect.value;
      renderInternalCalendar();
      renderInternalList();
    });

    els.filtroEncargadoSelect.addEventListener("change", () => {
      state.filtroEncargadoId = els.filtroEncargadoSelect.value;
      renderInternalList();
    });

    // Reasignación flexible de encargado en 1 clic
    els.internalList.addEventListener("change", async (e) => {
      const select = e.target.closest('select[data-action="reasignar"]');
      if (!select) return;
      const reservaId = select.dataset.id;
      const reservaActual = state.reservas.find((r) => r.id === reservaId);
      const previoEncargadoId = reservaActual ? reservaActual.encargadoId || "" : "";
      const miembro = state.miembros.find((m) => m.id === select.value);
      if (!miembro) {
        select.value = previoEncargadoId;
        return;
      }

      select.disabled = true;
      try {
        await store.reasignarEncargado(reservaId, {
          id: miembro.id,
          nombre: miembro.nombre
        });
        showToast(`Llave reasignada al instante a ${miembro.nombre}.`, "success");
      } catch (err) {
        select.value = previoEncargadoId;
        showToast(err.message || "Error al reasignar encargado.", "error");
      } finally {
        select.disabled = false;
      }
    });

    // Cancelar evento confirmado o ir a pendientes
    els.internalList.addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;

      if (btn.dataset.action === "ir-pendientes") {
        switchTab("pendientes");
        return;
      }

      if (btn.dataset.action === "cancelar") {
        const res = await confirmDialog({
          title: "Cancelar reserva confirmada",
          message: "Esta acción liberará el horario en el calendario público de inmediato.",
          confirmText: "Cancelar reserva",
          danger: true,
          showInput: true,
          inputLabel: "Motivo de cancelación (opcional)",
          inputPlaceholder: "Ej.: Cancelado por el afiliado"
        });
        if (!res.confirmed) return;

        try {
          await store.rechazarOCancelarReserva(btn.dataset.id, "cancelado", res.inputValue);
          showToast("Reserva cancelada y horario liberado.", "info");
        } catch (err) {
          showToast(err.message || "No se pudo cancelar la reserva.", "error");
        }
      }
    });

    // Nueva reserva directa
    els.btnNewDirect.addEventListener("click", openDirectBookingModal);
    els.dirTipo.addEventListener("change", () => {
      els.dirTituloWrap.hidden = els.dirTipo.value !== "taller";
    });
    els.dirFecha.addEventListener("change", validateDirectBooking);
    els.dirInicio.addEventListener("change", validateDirectBooking);
    els.dirFin.addEventListener("change", validateDirectBooking);
    els.formDirecta.addEventListener("submit", handleDirectSubmit);
    els.modalDirecta.addEventListener("click", (e) => {
      if (e.target === els.modalDirecta || e.target.closest("[data-close-modal]")) {
        closeModal(els.modalDirecta);
      }
    });

    // Gestión de integrantes de la comisión
    els.formMiembro.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nombre = els.inputMiembroNombre.value.trim();
      const rol = els.inputMiembroRol.value.trim();
      const telefono = els.inputMiembroTel.value.trim();
      if (!nombre) return;

      try {
        await store.agregarMiembroComision({ nombre, rol, telefono });
        els.formMiembro.reset();
        showToast(`${nombre} agregado a la Comisión.`, "success");
      } catch (err) {
        showToast(err.message || "Error al agregar integrante.", "error");
      }
    });

    els.miembrosList.addEventListener("click", async (e) => {
      const btnInit = e.target.closest('[data-action="cargar-iniciales"]');
      if (btnInit) {
        btnInit.disabled = true;
        try {
          await store.cargarMiembrosIniciales();
          showToast("Lista inicial de integrantes cargada.", "success");
        } catch (err) {
          showToast(err.message || "Error al cargar integrantes.", "error");
        }
        return;
      }

      const btnToggle = e.target.closest("[data-member-toggle]");
      if (btnToggle) {
        const id = btnToggle.dataset.memberToggle;
        const actual = btnToggle.dataset.memberActivo === "true";
        try {
          await store.actualizarMiembroComision(id, { activo: !actual });
          showToast(actual ? "Integrante pausado." : "Integrante habilitado nuevamente.", "info");
        } catch (err) {
          showToast(err.message || "No se pudo actualizar.", "error");
        }
        return;
      }

      const btnDelete = e.target.closest("[data-member-delete]");
      if (btnDelete) {
        const id = btnDelete.dataset.memberDelete;
        const nombre = btnDelete.dataset.memberName;
        const res = await confirmDialog({
          title: "Quitar integrante",
          message: `¿Seguro que querés eliminar a ${nombre} de la lista de encargados? Los eventos pasados conservarán su nombre.`,
          confirmText: "Quitar",
          danger: true
        });
        if (!res.confirmed) return;

        try {
          await store.eliminarMiembroComision(id);
          showToast("Integrante quitado de la lista.", "info");
        } catch (err) {
          showToast(err.message || "No se pudo eliminar.", "error");
        }
      }
    });
  }

  function renderAll() {
    renderStats();
    renderWhatsAppNotifyBanner();
    renderPendientes();
    renderFiltroEncargado();
    renderInternalCalendar();
    renderInternalList();
    renderMiembros();
  }

  populateDirectTimeSelects();
  bindEvents();
  switchTab("pendientes");

  return {
    setReservas(lista) {
      state.reservas = lista || [];
      renderAll();
    },
    setMiembros(lista) {
      state.miembros = lista || [];
      renderAll();
    }
  };
}
