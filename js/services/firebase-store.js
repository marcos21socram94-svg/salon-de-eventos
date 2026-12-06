/**
 * Adaptador real de Firebase (Firestore + Firebase Authentication) — Plan Spark ($0).
 *
 * Arquitectura de seguridad en 2 colecciones:
 * - `disponibilidad/{id}`: pública (solo fecha, horario, estado y etiqueta pública).
 * - `reservas/{id}`: privada (teléfono, nombre, descripción, relación, encargado).
 * - `comision_miembros/{id}`: privada (lista de encargados habilitados de llave).
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  writeBatch,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  inMemoryPersistence
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import { FIREBASE_CONFIG, APP_CONFIG } from "../config.js";
import { haySuperposicion, formatHoraVisible } from "../utils/dates.js";
import { computeEtiquetaPublica } from "../utils/ui.js";

export function createFirebaseStore() {
  const app = initializeApp(FIREBASE_CONFIG);
  const db = getFirestore(app);
  const auth = getAuth(app);

  // En navegadores embebidos restrictivos (como Facebook IAB en modo privado),
  // browserLocalPersistence puede fallar: hacemos fallback limpio a memoria.
  setPersistence(auth, browserLocalPersistence).catch(() => {
    setPersistence(auth, inMemoryPersistence).catch(() => {});
  });

  const colDisponibilidad = () => collection(db, "disponibilidad");
  const colReservas = () => collection(db, "reservas");
  const colMiembros = () => collection(db, "comision_miembros");

  return {
    mode: "firebase",

    // =========================================================================
    // AUTENTICACIÓN DE COMISIÓN
    // =========================================================================
    onAuthChange(callback) {
      return onAuthStateChanged(auth, (user) => {
        callback(user ? { uid: user.uid, email: user.email } : null);
      });
    },

    async loginComision(email, password) {
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        return { uid: cred.user.uid, email: cred.user.email };
      } catch (err) {
        const code = err?.code || "";
        if (
          code === "auth/invalid-credential" ||
          code === "auth/wrong-password" ||
          code === "auth/user-not-found" ||
          code === "auth/invalid-email"
        ) {
          throw new Error("Correo o clave incorrectos. Verificá los datos con la Comisión.");
        }
        if (code === "auth/too-many-requests") {
          throw new Error("Demasiados intentos fallidos. Esperá unos minutos e intentá de nuevo.");
        }
        throw new Error("No se pudo iniciar sesión. Verificá tu conexión y configuración de Firebase.");
      }
    },

    async logoutComision() {
      await signOut(auth);
    },

    // =========================================================================
    // SUSCRIPCIONES EN TIEMPO REAL
    // =========================================================================

    /**
     * Vista Pública: lee ÚNICAMENTE la colección `disponibilidad` (sin datos privados).
     */
    subscribeDisponibilidadPublica(onData, onError) {
      const q = query(colDisponibilidad(), orderBy("fecha", "asc"));
      return onSnapshot(
        q,
        (snap) => {
          const items = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.horaInicio.localeCompare(b.horaInicio));
          onData(items);
        },
        (err) => {
          console.error("Error leyendo disponibilidad:", err);
          if (onError) onError(err);
        }
      );
    },

    /**
     * Panel Comisión: lee todas las solicitudes/reservas con datos privados completos.
     */
    subscribeReservasPrivadas(onData, onError) {
      const q = query(colReservas(), orderBy("fecha", "asc"));
      return onSnapshot(
        q,
        (snap) => {
          const items = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.horaInicio.localeCompare(b.horaInicio));
          onData(items);
        },
        (err) => {
          console.error("Error leyendo reservas:", err);
          if (onError) onError(err);
        }
      );
    },

    /**
     * Panel Comisión: lee la lista de integrantes habilitados para abrir/cerrar el salón.
     */
    subscribeMiembrosComision(onData, onError) {
      const q = query(colMiembros(), orderBy("nombre", "asc"));
      return onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          onData(items);
        },
        (err) => {
          console.error("Error leyendo miembros:", err);
          if (onError) onError(err);
        }
      );
    },

    // =========================================================================
    // OPERACIONES PÚBLICAS
    // =========================================================================

    /**
     * Crea una solicitud en estado PENDIENTE de forma atómica en ambas colecciones:
     * - `reservas/{id}` (datos completos, privados)
     * - `disponibilidad/{id}` (solo datos públicos seguros)
     */
    async crearSolicitudPublica(payload) {
      // Validación contra eventos ya CONFIRMADOS ese día
      const qDia = query(colDisponibilidad(), where("fecha", "==", payload.fecha));
      const snapDia = await getDocs(qDia);
      const conflicto = snapDia.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .find(
          (ev) =>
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

      const nuevaRef = doc(colReservas());
      const id = nuevaRef.id;
      const dispRef = doc(db, "disponibilidad", id);

      const etiquetaPublica = computeEtiquetaPublica({
        tipoUso: payload.tipoUso,
        tituloPublico: payload.tituloPublico,
        mostrarTituloPublico: payload.mostrarTituloPublico,
        estado: "pendiente"
      });

      const batch = writeBatch(db);

      batch.set(nuevaRef, {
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
        creadoEn: serverTimestamp()
      });

      batch.set(dispRef, {
        fecha: payload.fecha,
        horaInicio: payload.horaInicio,
        horaFin: payload.horaFin,
        estado: "pendiente",
        tipoUso: payload.tipoUso,
        etiquetaPublica,
        creadoEn: serverTimestamp()
      });

      await batch.commit();
      return { id, ...payload, estado: "pendiente", etiquetaPublica };
    },

    // =========================================================================
    // OPERACIONES DE LA COMISIÓN
    // =========================================================================

    /**
     * Aprueba una solicitud PENDIENTE:
     * 1. Exige un Encargado de Salón seleccionado.
     * 2. Verifica nuevamente en Firestore que no exista otro evento CONFIRMADO solapado.
     * 3. Actualiza atómicamente `reservas` y `disponibilidad`.
     */
    async confirmarSolicitud(reservaId, encargado) {
      if (!encargado || !encargado.id || !encargado.nombre) {
        throw new Error("Debés seleccionar un Encargado de Salón antes de confirmar.");
      }

      const resRef = doc(db, "reservas", reservaId);
      const resSnap = await getDoc(resRef);
      if (!resSnap.exists()) {
        throw new Error("La solicitud ya no existe.");
      }
      const target = { id: resSnap.id, ...resSnap.data() };

      // Re-validar superposición en servidor antes de confirmar
      const qConfirmados = query(
        colReservas(),
        where("fecha", "==", target.fecha),
        where("estado", "==", "confirmado")
      );
      const snapConfirmados = await getDocs(qConfirmados);
      const conflicto = snapConfirmados.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .find(
          (ev) =>
            ev.id !== reservaId &&
            haySuperposicion(target.horaInicio, target.horaFin, ev.horaInicio, ev.horaFin)
        );

      if (conflicto) {
        const err = new Error(
          `No se puede confirmar: choca con el evento confirmado de ${conflicto.responsableNombre} (${formatHoraVisible(conflicto.horaInicio)} a ${formatHoraVisible(conflicto.horaFin)} hs).`
        );
        err.code = "CONFLICTO_HORARIO";
        throw err;
      }

      const etiquetaPublica = computeEtiquetaPublica({
        tipoUso: target.tipoUso,
        tituloPublico: target.tituloPublico,
        mostrarTituloPublico: target.mostrarTituloPublico,
        estado: "confirmado"
      });

      const batch = writeBatch(db);
      batch.update(resRef, {
        estado: "confirmado",
        encargadoId: encargado.id,
        encargadoNombre: encargado.nombre,
        confirmadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp()
      });

      batch.set(
        doc(db, "disponibilidad", reservaId),
        {
          fecha: target.fecha,
          horaInicio: target.horaInicio,
          horaFin: target.horaFin,
          estado: "confirmado",
          tipoUso: target.tipoUso,
          etiquetaPublica,
          creadoEn: target.creadoEn || serverTimestamp()
        },
        { merge: true }
      );

      await batch.commit();
      return { ...target, estado: "confirmado", encargadoId: encargado.id, encargadoNombre: encargado.nombre };
    },

    /**
     * Permite a la Comisión cargar directamente una reserva ya CONFIRMADA con encargado.
     */
    async crearReservaDirecta(payload, encargado) {
      if (!encargado || !encargado.id || !encargado.nombre) {
        throw new Error("Debés seleccionar un Encargado de Salón.");
      }

      const qConfirmados = query(
        colReservas(),
        where("fecha", "==", payload.fecha),
        where("estado", "==", "confirmado")
      );
      const snapConfirmados = await getDocs(qConfirmados);
      const conflicto = snapConfirmados.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .find((ev) => haySuperposicion(payload.horaInicio, payload.horaFin, ev.horaInicio, ev.horaFin));

      if (conflicto) {
        const err = new Error(
          `Conflicto horario: ya existe una reserva confirmada de ${formatHoraVisible(conflicto.horaInicio)} a ${formatHoraVisible(conflicto.horaFin)} hs.`
        );
        err.code = "CONFLICTO_HORARIO";
        throw err;
      }

      const nuevaRef = doc(colReservas());
      const id = nuevaRef.id;
      const dispRef = doc(db, "disponibilidad", id);

      const etiquetaPublica = computeEtiquetaPublica({
        tipoUso: payload.tipoUso,
        tituloPublico: payload.tituloPublico,
        mostrarTituloPublico: payload.mostrarTituloPublico,
        estado: "confirmado"
      });

      const batch = writeBatch(db);
      batch.set(nuevaRef, {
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
        creadoEn: serverTimestamp(),
        confirmadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp()
      });

      batch.set(dispRef, {
        fecha: payload.fecha,
        horaInicio: payload.horaInicio,
        horaFin: payload.horaFin,
        estado: "confirmado",
        tipoUso: payload.tipoUso,
        etiquetaPublica,
        creadoEn: serverTimestamp()
      });

      await batch.commit();
      return { id, ...payload, estado: "confirmado", encargadoId: encargado.id, encargadoNombre: encargado.nombre };
    },

    /**
     * Reasignación flexible de encargado con un solo clic sobre cualquier evento CONFIRMADO.
     */
    async reasignarEncargado(reservaId, encargado) {
      if (!encargado || !encargado.id || !encargado.nombre) {
        throw new Error("Encargado inválido.");
      }
      await updateDoc(doc(db, "reservas", reservaId), {
        encargadoId: encargado.id,
        encargadoNombre: encargado.nombre,
        actualizadoEn: serverTimestamp()
      });
    },

    /**
     * Rechaza una solicitud pendiente o cancela una reserva confirmada.
     * Conserva el registro histórico en `reservas` y libera inmediatamente el horario en `disponibilidad`.
     */
    async rechazarOCancelarReserva(reservaId, estadoFinal = "rechazado", motivo = "") {
      const batch = writeBatch(db);
      batch.update(doc(db, "reservas", reservaId), {
        estado: estadoFinal,
        motivoCancelacion: motivo || "",
        actualizadoEn: serverTimestamp()
      });
      batch.delete(doc(db, "disponibilidad", reservaId));
      await batch.commit();
    },

    // =========================================================================
    // GESTIÓN DE INTEGRANTES DE LA COMISIÓN
    // =========================================================================

    async agregarMiembroComision({ nombre, telefono = "", rol = "" }) {
      const limpio = nombre.trim();
      if (!limpio) throw new Error("El nombre es obligatorio.");
      await addDoc(colMiembros(), {
        nombre: limpio,
        telefono: telefono.trim(),
        rol: rol.trim(),
        activo: true,
        creadoEn: serverTimestamp()
      });
    },

    async actualizarMiembroComision(miembroId, cambios) {
      await updateDoc(doc(db, "comision_miembros", miembroId), {
        ...cambios,
        actualizadoEn: serverTimestamp()
      });
    },

    async eliminarMiembroComision(miembroId) {
      await deleteDoc(doc(db, "comision_miembros", miembroId));
    },

    async cargarMiembrosIniciales() {
      const batch = writeBatch(db);
      for (const m of APP_CONFIG.comisionInicial) {
        const ref = doc(colMiembros());
        batch.set(ref, {
          nombre: m.nombre,
          telefono: m.telefono || "",
          rol: m.rol || "",
          activo: true,
          creadoEn: serverTimestamp()
        });
      }
      await batch.commit();
    }
  };
}
