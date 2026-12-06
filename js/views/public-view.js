/**
 * VISTA PÚBLICA (Afiliados y vecinos desde el enlace de Facebook).
 * - Sin registro ni login.
 * - Solo consume la colección pública `disponibilidad` (sin teléfonos ni datos privados).
 * - Calendario mensual + agenda diaria de franjas + formulario de solicitud con aviso opcional por WhatsApp.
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
  calcularFranjasLibres,
  construirGrillaMes,
  evaluarEstadoDia
} from "../utils/dates.js";
import {
  escapeHTML,
  buildWhatsAppURL,
  buildMensajeSolicitudComision,
  showToast,
  openModal,
  closeModal
} from "../utils/ui.js";

export function createPublicView({ store }) {
  const hoy = getHoyISO();
  const hoyDate = parseDateISO(hoy);

  const state = {
    disponibilidad: [],
    viewYear: hoyDate.getFullYear(),
    viewMonth: hoyDate.getMonth(), // 0-based
    selectedDate: hoy,
    ultimaSolicitud: null,
    enviando: false
  };

  // Referencias DOM
  const els = {
    monthLabel: document.getElementById("pub-month-label"),
    calendarGrid: document.getElementById("pub-calendar-grid"),
    btnPrevMonth: document.getElementById("pub-prev-month"),
    btnNextMonth: document.getElementById("pub-next-month"),
    btnToday: document.getElementById("pub-today-btn"),
    dayTitle: document.getElementById("pub-day-title"),
    daySubtitle: document.getElementById("pub-day-subtitle"),
    daySlots: document.getElementById("pub-day-slots"),
    btnRequestDay: document.getElementById("pub-request-day-btn"),

    // Modal de solicitud
    modal: document.getElementById("modal-solicitud"),
    formWrap: document.getElementById("solicitud-form-wrap"),
    successWrap: document.getElementById("solicitud-success-wrap"),
    form: document.getElementById("form-solicitud"),
    inputFecha: document.getElementById("sol-fecha"),
    selectInicio: document.getElementById("sol-hora-inicio"),
    selectFin: document.getElementById("sol-hora-fin"),
    overlapAlert: document.getElementById("sol-overlap-alert"),
    selectTipo: document.getElementById("sol-tipo-uso"),
    tallerExtra: document.getElementById("sol-taller-extra"),
    inputTituloPublico: document.getElementById("sol-titulo-publico"),
    checkMostrarTitulo: document.getElementById("sol-mostrar-titulo"),
    inputDescripcion: document.getElementById("sol-descripcion"),
    inputNombre: document.getElementById("sol-nombre"),
    selectRelacion: document.getElementById("sol-relacion"),
    inputTelefono: document.getElementById("sol-telefono"),
    btnSubmit: document.getElementById("sol-submit-btn"),

    // Pantalla de éxito tras enviar
    successSummary: document.getElementById("solicitud-success-summary"),
    btnWhatsappComision: document.getElementById("solicitud-whatsapp-btn"),
    btnSuccessClose: document.getElementById("solicitud-success-close")
  };

  function populateTimeSelects() {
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

    els.selectInicio.innerHTML = inicioOpts
      .map((o) => `<option value="${o.value}">${o.label}</option>`)
      .join("");
    els.selectFin.innerHTML = finOpts
      .map((o) => `<option value="${o.value}">${o.label}</option>`)
      .join("");
  }

  function eventosDeFecha(fechaISO) {
    return state.disponibilidad
      .filter((item) => item.fecha === fechaISO)
      .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
  }

  function renderCalendar() {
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
        const eventos = eventosDeFecha(cell.iso);
        const estadoDia = evaluarEstadoDia(
          eventos,
          APP_CONFIG.horarioApertura,
          APP_CONFIG.horarioCierre,
          APP_CONFIG.duracionMinimaMinutos
        );
        const isPast = cell.iso < hoy;
        const isToday = cell.iso === hoy;
        const isSelected = cell.iso === state.selectedDate;

        const hasConfirmado = eventos.some((e) => e.estado === "confirmado");
        const hasPendiente = eventos.some((e) => e.estado === "pendiente");

        const classes = [
          "cal-day",
          `cal-day--${estadoDia}`,
          isPast ? "cal-day--past" : "",
          isToday ? "cal-day--today" : "",
          isSelected ? "cal-day--selected" : ""
        ]
          .filter(Boolean)
          .join(" ");

        const dots = [];
        if (hasConfirmado) dots.push(`<span class="dot dot--confirmed" title="Reservado"></span>`);
        if (hasPendiente) dots.push(`<span class="dot dot--pending" title="Pendiente"></span>`);
        if (!hasConfirmado && !hasPendiente && !isPast) {
          dots.push(`<span class="dot dot--available" title="Disponible"></span>`);
        }

        const ariaState =
          estadoDia === "completo"
            ? "Ocupado completo"
            : estadoDia === "parcial"
              ? "Parcialmente ocupado"
              : estadoDia === "pendiente"
                ? "Tiene solicitudes pendientes"
                : "Disponible";

        return `
          <button
            type="button"
            class="${classes}"
            data-date="${cell.iso}"
            aria-pressed="${isSelected}"
            aria-label="${formatFechaHumana(cell.iso)}, ${ariaState}"
          >
            <span class="cal-day__num">${cell.day}</span>
            <span class="cal-day__dots">${dots.join("")}</span>
          </button>
        `;
      })
      .join("");

    els.calendarGrid.innerHTML = headerHTML + daysHTML;
  }

  function renderSelectedDay() {
    const fecha = state.selectedDate;
    const isPast = fecha < hoy;
    const eventos = eventosDeFecha(fecha);
    const libres = isPast
      ? []
      : calcularFranjasLibres(
          eventos,
          APP_CONFIG.horarioApertura,
          APP_CONFIG.horarioCierre,
          APP_CONFIG.duracionMinimaMinutos
        );

    els.dayTitle.textContent = formatFechaHumana(fecha, true);

    if (isPast) {
      els.daySubtitle.textContent = "Fecha pasada (solo consulta histórica).";
      els.btnRequestDay.disabled = true;
      els.btnRequestDay.textContent = "Fecha no disponible";
    } else if (libres.length === 0) {
      els.daySubtitle.textContent = "Sin franjas libres este día.";
      els.btnRequestDay.disabled = true;
      els.btnRequestDay.textContent = "Día completo";
    } else if (eventos.length === 0) {
      els.daySubtitle.textContent = "Todo el día disponible. Tocá una franja para solicitar turno.";
      els.btnRequestDay.disabled = false;
      els.btnRequestDay.textContent = "Solicitar turno para este día";
    } else {
      els.daySubtitle.textContent = `${libres.length} franja(s) libre(s) disponible(s).`;
      els.btnRequestDay.disabled = false;
      els.btnRequestDay.textContent = "Solicitar turno en horario libre";
    }

    const bloques = [];

    // 1. Eventos confirmados y pendientes del día
    if (eventos.length > 0) {
      bloques.push(`<div class="slots-group-label">Horarios reservados o solicitados</div>`);
      for (const ev of eventos) {
        const isConf = ev.estado === "confirmado";
        const badgeText = isConf ? "Reservado" : "Pendiente de confirmación";
        const badgeClass = isConf ? "badge--confirmed" : "badge--pending";
        const cardClass = isConf ? "slot-card--confirmed" : "slot-card--pending";

        // Privacidad: nunca se muestra nombre ni teléfono privado
        const tituloVisible =
          ev.etiquetaPublica || (isConf ? "Ocupado" : "Pendiente de confirmación");
        const notaExtra = isConf
          ? ev.tipoUso === "taller"
            ? "Actividad / Taller"
            : "Horario no disponible"
          : "Alguien ya solicitó este horario (en revisión por la Comisión)";

        bloques.push(`
          <div class="slot-card ${cardClass}">
            <div class="slot-card__time">
              ${formatHoraVisible(ev.horaInicio)} – ${formatHoraVisible(ev.horaFin)} hs
            </div>
            <div class="slot-card__body">
              <div class="slot-card__header">
                <strong>${escapeHTML(tituloVisible)}</strong>
                <span class="badge ${badgeClass}">${badgeText}</span>
              </div>
              <p class="slot-card__meta">${escapeHTML(notaExtra)}</p>
            </div>
          </div>
        `);
      }
    }

    // 2. Franjas disponibles tocables para pre-rellenar el formulario
    if (!isPast && libres.length > 0) {
      bloques.push(`<div class="slots-group-label">Franjas disponibles (tocá para pedir turno)</div>`);
      for (const franja of libres) {
        const pendientesEnFranja = buscarConflictos(
          eventos,
          fecha,
          franja.horaInicio,
          franja.horaFin,
          { soloEstado: "pendiente" }
        );
        const avisoPendiente =
          pendientesEnFranja.length > 0
            ? `<span class="slot-card__hint">Incluye horarios con pedido pendiente</span>`
            : `<span class="slot-card__hint">Libre — tocar para solicitar</span>`;

        bloques.push(`
          <button
            type="button"
            class="slot-card slot-card--available slot-card--interactive"
            data-pick-start="${franja.horaInicio}"
            data-pick-end="${franja.horaFin}"
          >
            <div class="slot-card__time">
              ${formatHoraVisible(franja.horaInicio)} – ${formatHoraVisible(franja.horaFin)} hs
            </div>
            <div class="slot-card__body">
              <div class="slot-card__header">
                <strong>Disponible</strong>
                <span class="badge badge--available">Pedir turno →</span>
              </div>
              ${avisoPendiente}
            </div>
          </button>
        `);
      }
    } else if (eventos.length === 0 && isPast) {
      bloques.push(`<p class="empty-note">No hubo eventos registrados en esta fecha.</p>`);
    }

    els.daySlots.innerHTML = bloques.join("");
  }

  function render() {
    renderCalendar();
    renderSelectedDay();
  }

  // ===========================================================================
  // MODAL DE SOLICITUD DE TURNO
  // ===========================================================================

  function openBookingModal(fecha, horaInicioSugerida, horaFinSugerida) {
    els.formWrap.hidden = false;
    els.successWrap.hidden = true;
    els.form.reset();

    els.inputFecha.min = hoy;
    els.inputFecha.value = fecha >= hoy ? fecha : hoy;

    // Elegir horarios sugeridos coherentes
    const defaultStart = horaInicioSugerida || "14:00";
    let defaultEnd = horaFinSugerida || "18:00";
    if (timeToMinutes(defaultEnd) - timeToMinutes(defaultStart) > 240 && !horaFinSugerida) {
      defaultEnd = "18:00";
    }
    if (timeToMinutes(defaultEnd) <= timeToMinutes(defaultStart)) {
      const nextMin = Math.min(APP_CONFIG.horarioCierre * 60, timeToMinutes(defaultStart) + 120);
      defaultEnd = `${String(Math.floor(nextMin / 60)).padStart(2, "0")}:${String(nextMin % 60).padStart(2, "0")}`;
    }

    els.selectInicio.value = defaultStart;
    els.selectFin.value = defaultEnd;
    if (!els.selectInicio.value) els.selectInicio.selectedIndex = 0;
    if (!els.selectFin.value) els.selectFin.selectedIndex = els.selectFin.options.length - 1;

    els.selectTipo.value = "privado";
    els.tallerExtra.hidden = true;
    els.checkMostrarTitulo.checked = true;

    validarHorarioEnVivo();
    openModal(els.modal);
  }

  function validarHorarioEnVivo() {
    const fecha = els.inputFecha.value;
    const inicio = els.selectInicio.value;
    const fin = els.selectFin.value;

    const minInicio = timeToMinutes(inicio);
    const minFin = timeToMinutes(fin);

    if (!fecha || fecha < hoy) {
      setOverlapMessage("error", "Seleccioná una fecha de hoy en adelante.");
      els.btnSubmit.disabled = true;
      return false;
    }

    if (minFin <= minInicio) {
      setOverlapMessage("error", "La hora de finalización debe ser posterior a la hora de inicio.");
      els.btnSubmit.disabled = true;
      return false;
    }

    if (minFin - minInicio < APP_CONFIG.duracionMinimaMinutos) {
      setOverlapMessage(
        "error",
        `La duración mínima de reserva es de ${APP_CONFIG.duracionMinimaMinutos} minutos.`
      );
      els.btnSubmit.disabled = true;
      return false;
    }

    const eventos = eventosDeFecha(fecha);
    const choquesConfirmados = buscarConflictos(eventos, fecha, inicio, fin, {
      soloEstado: "confirmado"
    });

    if (choquesConfirmados.length > 0) {
      const c = choquesConfirmados[0];
      setOverlapMessage(
        "error",
        `Ese horario se superpone con un evento ya reservado (${formatHoraVisible(c.horaInicio)} a ${formatHoraVisible(c.horaFin)} hs). Elegí otra franja.`
      );
      els.btnSubmit.disabled = true;
      return false;
    }

    const choquesPendientes = buscarConflictos(eventos, fecha, inicio, fin, {
      soloEstado: "pendiente"
    });

    if (choquesPendientes.length > 0) {
      const p = choquesPendientes[0];
      setOverlapMessage(
        "warning",
        `Atención: ya hay una solicitud pendiente entre ${formatHoraVisible(p.horaInicio)} y ${formatHoraVisible(p.horaFin)} hs. Podés enviar tu pedido y la Comisión definirá el orden.`
      );
      els.btnSubmit.disabled = false;
      return true;
    }

    setOverlapMessage("success", "Horario disponible para solicitar.");
    els.btnSubmit.disabled = false;
    return true;
  }

  function setOverlapMessage(tipo, texto) {
    els.overlapAlert.hidden = false;
    els.overlapAlert.className = `inline-alert inline-alert--${tipo}`;
    els.overlapAlert.textContent = texto;
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (state.enviando) return;
    if (!validarHorarioEnVivo()) return;

    const payload = {
      fecha: els.inputFecha.value,
      horaInicio: els.selectInicio.value,
      horaFin: els.selectFin.value,
      tipoUso: els.selectTipo.value,
      tituloPublico:
        els.selectTipo.value === "taller" ? els.inputTituloPublico.value.trim() : "",
      mostrarTituloPublico:
        els.selectTipo.value === "taller" ? els.checkMostrarTitulo.checked : false,
      descripcion: els.inputDescripcion.value.trim(),
      responsableNombre: els.inputNombre.value.trim(),
      relacionGremio: els.selectRelacion.value,
      telefono: els.inputTelefono.value.trim()
    };

    if (!payload.descripcion || !payload.responsableNombre || !payload.telefono) {
      showToast("Completá todos los campos obligatorios.", "warning");
      return;
    }

    state.enviando = true;
    els.btnSubmit.disabled = true;
    els.btnSubmit.textContent = "Enviando solicitud...";

    try {
      const creada = await store.crearSolicitudPublica(payload);
      state.ultimaSolicitud = creada;
      state.selectedDate = payload.fecha;

      // Mostrar pantalla de éxito + botón opcional de WhatsApp
      els.formWrap.hidden = true;
      els.successWrap.hidden = false;

      els.successSummary.innerHTML = `
        <div class="summary-row"><span>Fecha:</span><strong>${escapeHTML(formatFechaHumana(payload.fecha, true))}</strong></div>
        <div class="summary-row"><span>Horario:</span><strong>${formatHoraVisible(payload.horaInicio)} a ${formatHoraVisible(payload.horaFin)} hs</strong></div>
        <div class="summary-row"><span>Responsable:</span><strong>${escapeHTML(payload.responsableNombre)} (${escapeHTML(payload.relacionGremio)})</strong></div>
        <div class="summary-row"><span>Estado actual:</span><span class="badge badge--pending">Pendiente de confirmación</span></div>
      `;

      const mensajeWA = buildMensajeSolicitudComision(payload, APP_CONFIG.nombreSalon);
      els.btnWhatsappComision.href = buildWhatsAppURL(APP_CONFIG.whatsappComision, mensajeWA);

      showToast("Solicitud enviada. Quedó en estado Pendiente.", "success");
    } catch (err) {
      showToast(err.message || "Error al enviar la solicitud.", "error", 4800);
      validarHorarioEnVivo();
    } finally {
      state.enviando = false;
      els.btnSubmit.textContent = "Enviar solicitud de turno";
      if (!els.formWrap.hidden) validarHorarioEnVivo();
    }
  }

  // ===========================================================================
  // EVENTOS
  // ===========================================================================

  function bindEvents() {
    els.btnPrevMonth.addEventListener("click", () => {
      if (state.viewMonth === 0) {
        state.viewMonth = 11;
        state.viewYear -= 1;
      } else {
        state.viewMonth -= 1;
      }
      renderCalendar();
    });

    els.btnNextMonth.addEventListener("click", () => {
      if (state.viewMonth === 11) {
        state.viewMonth = 0;
        state.viewYear += 1;
      } else {
        state.viewMonth += 1;
      }
      renderCalendar();
    });

    els.btnToday.addEventListener("click", () => {
      const d = parseDateISO(hoy);
      state.viewYear = d.getFullYear();
      state.viewMonth = d.getMonth();
      state.selectedDate = hoy;
      render();
    });

    els.calendarGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-date]");
      if (!btn) return;
      state.selectedDate = btn.dataset.date;
      render();
    });

    els.daySlots.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-pick-start]");
      if (!btn) return;
      openBookingModal(state.selectedDate, btn.dataset.pickStart, btn.dataset.pickEnd);
    });

    els.btnRequestDay.addEventListener("click", () => {
      const eventos = eventosDeFecha(state.selectedDate);
      const libres = calcularFranjasLibres(
        eventos,
        APP_CONFIG.horarioApertura,
        APP_CONFIG.horarioCierre,
        APP_CONFIG.duracionMinimaMinutos
      );
      const primera = libres[0];
      openBookingModal(
        state.selectedDate,
        primera ? primera.horaInicio : "14:00",
        primera ? primera.horaFin : "18:00"
      );
    });

    els.selectTipo.addEventListener("change", () => {
      els.tallerExtra.hidden = els.selectTipo.value !== "taller";
    });

    els.inputFecha.addEventListener("change", validarHorarioEnVivo);
    els.selectInicio.addEventListener("change", validarHorarioEnVivo);
    els.selectFin.addEventListener("change", validarHorarioEnVivo);

    els.form.addEventListener("submit", handleFormSubmit);

    els.btnSuccessClose.addEventListener("click", () => closeModal(els.modal));

    els.modal.addEventListener("click", (e) => {
      if (e.target === els.modal || e.target.closest("[data-close-modal]")) {
        closeModal(els.modal);
      }
    });
  }

  populateTimeSelects();
  bindEvents();

  return {
    setDisponibilidad(lista) {
      state.disponibilidad = lista || [];
      render();
      if (!els.modal.hidden && !els.formWrap.hidden) {
        validarHorarioEnVivo();
      }
    }
  };
}
