/**
 * Adaptador DEMO LOCAL (funciona sin credenciales de Firebase para pruebas inmediatas).
 * Replica exactamente la arquitectura de 2 colecciones (`disponibilidad` pública +
 * `reservas` privadas) y las validaciones de superposición y encargados.
 */

import { APP_CONFIG } from "../config.js";
import { getHoyISO, addDaysISO, haySuperposicion, formatHoraVisible } from "../utils/dates.js";
import { computeEtiquetaPublica } from "../utils/ui.js";

const STORAGE_KEY = "salon_gremio_demo_v1";

function safeReadStorage() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function safeWriteStorage(data) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // En WebViews restrictivos (ej. Facebook IAB privado), funciona en memoria sin fallar.
  }
}

function crearDatosSemilla() {
  const hoy = getHoyISO();
  const miembros = APP_CONFIG.comisionInicial.map((m, idx) => ({
    id: `m-${idx + 1}`,
    nombre: m.nombre,
    telefono: m.telefono,
    rol: m.rol,
    activo: true
  }));

  const reservas = [
    {
      id: "demo-1",
      fecha: addDaysISO(hoy, 2),
      horaInicio: "18:00",
      horaFin: "21:00",
      tipoUso: "taller",
      tituloPublico: "Taller de Folclore Abierto",
      mostrarTituloPublico: true,
      descripcion: "Clase semanal de danzas folclóricas para afiliados y vecinos.",
      responsableNombre: "Prof. Martín Sosa",
      relacionGremio: "Profe",
      telefono: "5491166661111",
      estado: "confirmado",
      encargadoId: miembros[0].id,
      encargadoNombre: miembros[0].nombre,
      creadoEn: Date.now() - 86400000 * 3
    },
    {
      id: "demo-2",
      fecha: addDaysISO(hoy, 4),
      horaInicio: "13:00",
      horaFin: "20:00",
      tipoUso: "privado",
      tituloPublico: "",
      mostrarTituloPublico: false,
      descripcion: "Cumpleaños familiar de 50 personas (almuerzo y merienda).",
      responsableNombre: "Silvina Morales",
      relacionGremio: "Afiliado",
      telefono: "5491166662222",
      estado: "confirmado",
      encargadoId: miembros[1].id,
      encargadoNombre: miembros[1].nombre,
      creadoEn: Date.now() - 86400000 * 2
    },
    {
      id: "demo-3",
      fecha: addDaysISO(hoy, 5),
      horaInicio: "15:00",
      horaFin: "19:30",
      tipoUso: "privado",
      tituloPublico: "",
      mostrarTituloPublico: false,
      descripcion: "Festejo de cumpleaños infantil (30 invitados aprox.).",
      responsableNombre: "Diego Benítez",
      relacionGremio: "Afiliado",
      telefono: "5491166663333",
      estado: "pendiente",
      encargadoId: null,
      encargadoNombre: null,
      creadoEn: Date.now() - 3600000 * 5
    },
    {
      id: "demo-4",
      fecha: addDaysISO(hoy, 4),
      horaInicio: "17:00",
      horaFin: "22:00",
      tipoUso: "privado",
      tituloPublico: "",
      mostrarTituloPublico: false,
      descripcion: "Reunión familiar nocturna (ejemplo de pedido que choca con uno confirmado).",
      responsableNombre: "Patricia Luna",
      relacionGremio: "Particular",
      telefono: "5491166664444",
      estado: "pendiente",
      encargadoId: null,
      encargadoNombre: null,
      creadoEn: Date.now() - 3600000 * 2
    }
  ];

  return { miembros, reservas };
}

export function createDemoStore() {
  let state = safeReadStorage() || crearDatosSemilla();
  let currentUser = null;

  const authListeners = new Set();
  const dispListeners = new Set();
  const resListeners = new Set();
  const memListeners = new Set();

  function buildPublicDisponibilidad() {
    return state.reservas
      .filter((r) => r.estado === "pendiente" || r.estado === "confirmado")
      .map((r) => ({
        id: r.id,
        fecha: r.fecha,
        horaInicio: r.horaInicio,
        horaFin: r.horaFin,
        estado: r.estado,
        tipoUso: r.tipoUso,
        etiquetaPublica: computeEtiquetaPublica({
          tipoUso: r.tipoUso,
          tituloPublico: r.tituloPublico,
          mostrarTituloPublico: r.mostrarTituloPublico,
          estado: r.estado
        })
      }))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.horaInicio.localeCompare(b.horaInicio));
  }

  function sortedReservas() {
    return [...state.reservas].sort(
      (a, b) => a.fecha.localeCompare(b.fecha) || a.horaInicio.localeCompare(b.horaInicio)
    );
  }

  function sortedMiembros() {
    return [...state.miembros].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }

  function persistAndNotify() {
    safeWriteStorage(state);
    const disp = buildPublicDisponibilidad();
    const res = sortedReservas();
    const mem = sortedMiembros();
    dispListeners.forEach((cb) => cb(disp));
    resListeners.forEach((cb) => cb(res));
    memListeners.forEach((cb) => cb(mem));
  }

  return {
    mode: "demo",

    onAuthChange(callback) {
      authListeners.add(callback);
      callback(currentUser);
      return () => authListeners.delete(callback);
    },

    async loginComision(email, password) {
      if (password !== APP_CONFIG.claveDemoComision) {
        throw new Error(`Clave incorrecta. En Modo Demo la clave es: ${APP_CONFIG.claveDemoComision}`);
      }
      currentUser = { uid: "demo-comision", email: email || APP_CONFIG.emailComisionPorDefecto };
      authListeners.forEach((cb) => cb(currentUser));
      return currentUser;
    },

    async logoutComision() {
      currentUser = null;
      authListeners.forEach((cb) => cb(null));
    },

    subscribeDisponibilidadPublica(onData) {
      dispListeners.add(onData);
      onData(buildPublicDisponibilidad());
      return () => dispListeners.delete(onData);
    },

    subscribeReservasPrivadas(onData) {
      resListeners.add(onData);
      onData(sortedReservas());
      return () => resListeners.delete(onData);
    },

    subscribeMiembrosComision(onData) {
      memListeners.add(onData);
      onData(sortedMiembros());
      return () => memListeners.delete(onData);
    },

    async crearSolicitudPublica(payload) {
      const conflicto = state.reservas.find(
        (ev) =>
          ev.fecha === payload.fecha &&
          ev.estado === "confirmado" &&
          haySuperposicion(payload.horaInicio, payload.horaFin, ev.horaInicio, ev.horaFin)
      );
      if (conflicto) {
        const err = new Error(
          `El horario elegido se superpone con una reserva ya confirmada (${formatHoraVisible(conflicto.horaInicio)} a ${formatHoraVisible(conflicto.horaFin)} hs).`
        );
        err.code = "CONFLICTO_HORARIO";
        throw err;
      }

      const nueva = {
        id: `demo-${Date.now()}`,
        fecha: payload.fecha,
        horaInicio: payload.horaInicio,
        horaFin: payload.horaFin,
        tipoUso: payload.tipoUso,
        tituloPublico: payload.tituloPublico || "",
        mostrarTituloPublico: Boolean(payload.mostrarTituloPublico),
        descripcion: payload.descripcion,
        responsableNombre: payload.responsableNombre,
        relacionGremio: payload.relacionGremio,
        telefono: payload.telefono,
        estado: "pendiente",
        encargadoId: null,
        encargadoNombre: null,
        creadoEn: Date.now()
      };

      state.reservas.push(nueva);
      persistAndNotify();
      return nueva;
    },

    async confirmarSolicitud(reservaId, encargado) {
      if (!encargado || !encargado.id || !encargado.nombre) {
        throw new Error("Debés seleccionar un Encargado de Salón antes de confirmar.");
      }
      const target = state.reservas.find((r) => r.id === reservaId);
      if (!target) throw new Error("La solicitud ya no existe.");

      const conflicto = state.reservas.find(
        (ev) =>
          ev.id !== reservaId &&
          ev.fecha === target.fecha &&
          ev.estado === "confirmado" &&
          haySuperposicion(target.horaInicio, target.horaFin, ev.horaInicio, ev.horaFin)
      );

      if (conflicto) {
        const err = new Error(
          `No se puede confirmar: choca con el evento confirmado de ${conflicto.responsableNombre} (${formatHoraVisible(conflicto.horaInicio)} a ${formatHoraVisible(conflicto.horaFin)} hs).`
        );
        err.code = "CONFLICTO_HORARIO";
        throw err;
      }

      target.estado = "confirmado";
      target.encargadoId = encargado.id;
      target.encargadoNombre = encargado.nombre;
      target.confirmadoEn = Date.now();
      target.actualizadoEn = Date.now();

      persistAndNotify();
      return { ...target };
    },

    async crearReservaDirecta(payload, encargado) {
      if (!encargado || !encargado.id || !encargado.nombre) {
        throw new Error("Debés seleccionar un Encargado de Salón.");
      }
      const conflicto = state.reservas.find(
        (ev) =>
          ev.fecha === payload.fecha &&
          ev.estado === "confirmado" &&
          haySuperposicion(payload.horaInicio, payload.horaFin, ev.horaInicio, ev.horaFin)
      );
      if (conflicto) {
        const err = new Error(
          `Conflicto horario: ya existe una reserva confirmada de ${formatHoraVisible(conflicto.horaInicio)} a ${formatHoraVisible(conflicto.horaFin)} hs.`
        );
        err.code = "CONFLICTO_HORARIO";
        throw err;
      }

      const nueva = {
        id: `demo-${Date.now()}`,
        fecha: payload.fecha,
        horaInicio: payload.horaInicio,
        horaFin: payload.horaFin,
        tipoUso: payload.tipoUso,
        tituloPublico: payload.tituloPublico || "",
        mostrarTituloPublico: Boolean(payload.mostrarTituloPublico),
        descripcion: payload.descripcion,
        responsableNombre: payload.responsableNombre,
        relacionGremio: payload.relacionGremio,
        telefono: payload.telefono,
        estado: "confirmado",
        encargadoId: encargado.id,
        encargadoNombre: encargado.nombre,
        creadoEn: Date.now(),
        confirmadoEn: Date.now()
      };

      state.reservas.push(nueva);
      persistAndNotify();
      return nueva;
    },

    async reasignarEncargado(reservaId, encargado) {
      const target = state.reservas.find((r) => r.id === reservaId);
      if (!target) throw new Error("Reserva no encontrada.");
      target.encargadoId = encargado.id;
      target.encargadoNombre = encargado.nombre;
      target.actualizadoEn = Date.now();
      persistAndNotify();
    },

    async rechazarOCancelarReserva(reservaId, estadoFinal = "rechazado", motivo = "") {
      const target = state.reservas.find((r) => r.id === reservaId);
      if (!target) return;
      target.estado = estadoFinal;
      target.motivoCancelacion = motivo || "";
      target.actualizadoEn = Date.now();
      persistAndNotify();
    },

    async agregarMiembroComision({ nombre, telefono = "", rol = "" }) {
      const limpio = nombre.trim();
      if (!limpio) throw new Error("El nombre es obligatorio.");
      state.miembros.push({
        id: `m-${Date.now()}`,
        nombre: limpio,
        telefono: telefono.trim(),
        rol: rol.trim(),
        activo: true
      });
      persistAndNotify();
    },

    async actualizarMiembroComision(miembroId, cambios) {
      const m = state.miembros.find((item) => item.id === miembroId);
      if (!m) return;
      Object.assign(m, cambios);
      persistAndNotify();
    },

    async eliminarMiembroComision(miembroId) {
      state.miembros = state.miembros.filter((item) => item.id !== miembroId);
      persistAndNotify();
    },

    async cargarMiembrosIniciales() {
      const nuevos = APP_CONFIG.comisionInicial.map((m, idx) => ({
        id: `m-init-${Date.now()}-${idx}`,
        nombre: m.nombre,
        telefono: m.telefono || "",
        rol: m.rol || "",
        activo: true
      }));
      state.miembros.push(...nuevos);
      persistAndNotify();
    }
  };
}
