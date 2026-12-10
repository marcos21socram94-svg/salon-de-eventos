/**
 * Adaptador real de Firebase (Firestore + Firebase Authentication) — Plan Spark ($0).
 *
 * Arquitectura blindada:
 * - `disponibilidad/{id}`: pública (solo fecha, horario, estado y etiqueta pública).
 *   Filtrada automáticamente desde 30 días atrás para cuidar la cuota gratuita Spark.
 * - `reservas/{id}`: privada (teléfono, nombre, descripción, relación, encargado).
 * - `comision_miembros/{id}`: privada (encargados habilitados de llave).
 * - `agenda_dias/{YYYY-MM-DD}`: documento candado diario para transacciones atómicas
 *   (`runTransaction`) que impiden doble reserva ante confirmaciones simultáneas.
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  initializeAppCheck,
  ReCaptchaV3Provider
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-check.js";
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
  limit,
  onSnapshot,
  writeBatch,
  runTransaction,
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

import {
  FIREBASE_CONFIG,
  APP_CONFIG,
  APP_CHECK_SITE_KEY,
  isAppCheckConfigured
} from "../config.js";
import {
  getHoyISO,
  addDaysISO,
  haySuperposicion,
  formatHoraVisible
} from "../utils/dates.js";
import { computeEtiquetaPublica } from "../utils/ui.js";

// Cuántos días pasados se consultan en la vista pública (protege cuota Spark $0)
const DIAS_HISTORIAL_PUBLICO = 30;

export function createFirebaseStore() {
  const app = initializeApp(FIREBASE_CONFIG);

  if (isAppCheckConfigured()) {
    try {
      initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(APP_CHECK_SITE_KEY.trim()),
        isTokenAutoRefreshEnabled: true
      });
    } catch (err) {
      console.warn("No se pudo inicializar Firebase App Check:", err);
    }
  }

  const db = getFirestore(app);
  const auth = getAuth(app);

  // En navegadores embebidos restrictivos (Facebook IAB privado),
  // browserLocalPersistence puede fallar: fallback limpio a memoria.
  setPersistence(auth, browserLocalPersistence).catch(() => {
    setPersistence(auth, inMemoryPersistence).catch(() => {});
  });

  const colDisponibilidad = () => collection(db, "disponibilidad");
  const colReservas = () => collection(db, "reservas");
  const colMiembros = () => collection(db, "comision_miembros");

  /**
   * Lee reservas ya confirmadas de una fecha para inicializar `agenda_dias/{fecha}`
   * la primera vez que se usa ese día (compatibilidad con reservas previas).
   */
  async function leerConfirmadosPreviosDelDia(fecha) {
    const qConfirmados = query(
      colReservas(),
      where("fecha", "==", fecha),
      where("estado", "==", "confirmado")
    );
    const snap = await getDocs(qConfirmados);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        horaInicio: data.horaInicio,
        horaFin: data.horaFin,
        responsableNombre: data.responsableNombre || "Evento confirmado"
      };
    });
  }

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
     * Vista Pública: lee ÚNICAMENTE `disponibilidad` desde hace 30 días en adelante.
     * Mantiene el consumo de lecturas mínimo dentro del Plan Spark ($0) a largo plazo.
     */
    subscribeDisponibilidadPublica(onData, onError) {
      const fechaCorte = addDaysISO(getHoyISO(), -DIAS_HISTORIAL_PUBLICO);
      const q = query(
        colDisponibilidad(),
        where("fecha", ">=", fechaCorte),
        orderBy("fecha", "asc"),
        limit(100)
      );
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
     * Crea una solicitud en estado PENDIENTE de forma atómica en `reservas` y `disponibilidad`.
     * Múltiples solicitudes simultáneas en estado pendiente están permitidas;
     * la exclusividad horaria se garantiza atómicamente al confirmar.
     */
    async crearSolicitudPublica(payload) {
      const qDia = query(
        colDisponibilidad(),
        where("fecha", "==", payload.fecha),
        limit(50)
      );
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
    // OPERACIONES DE LA COMISIÓN (CON TRANSACCIONES ATÓMICAS ANTI-DOBLE-RESERVA)
    // =========================================================================

    /**
     * Aprueba una solicitud PENDIENTE usando `runTransaction` + candado `agenda_dias/{fecha}`:
     * Si dos miembros confirman al mismo milisegundo dos pedidos superpuestos,
     * solo el primero se aprueba y el segundo falla limpiamente con CONFLICTO_HORARIO.
     */
    async confirmarSolicitud(reservaId, encargado) {
      if (!encargado || !encargado.id || !encargado.nombre) {
        throw new Error("Debés seleccionar un Encargado de Salón antes de confirmar.");
      }

      const resRef = doc(db, "reservas", reservaId);
      const preSnap = await getDoc(resRef);
      if (!preSnap.exists()) {
        throw new Error("La solicitud ya no existe.");
      }
      const fecha = preSnap.data().fecha;
      const diaRef = doc(db, "agenda_dias", fecha);
      const dispRef = doc(db, "disponibilidad", reservaId);

      // Respaldo de confirmados existentes si aún no se creó `agenda_dias/{fecha}`
      const semillaPrevios = await leerConfirmadosPreviosDelDia(fecha);

      return await runTransaction(db, async (tx) => {
        // 1. Todas las lecturas primero (regla estricta de Firestore Transactions)
        const [resSnap, diaSnap] = await Promise.all([tx.get(resRef), tx.get(diaRef)]);
        if (!resSnap.exists()) {
          throw new Error("La solicitud ya no existe.");
        }

        const target = { id: resSnap.id, ...resSnap.data() };
        if (target.estado !== "pendiente") {
          throw new Error("Esta solicitud ya fue procesada por otro miembro de la Comisión.");
        }

        const confirmadosDia = diaSnap.exists()
          ? diaSnap.data().confirmados || []
          : semillaPrevios;

        const conflicto = confirmadosDia.find(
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

        const nuevaListaConfirmados = [
          ...confirmadosDia.filter((ev) => ev.id !== reservaId),
          {
            id: reservaId,
            horaInicio: target.horaInicio,
            horaFin: target.horaFin,
            responsableNombre: target.responsableNombre
          }
        ];

        // 2. Escrituras atómicas
        tx.set(diaRef, {
          fecha,
          confirmados: nuevaListaConfirmados,
          actualizadoEn: serverTimestamp()
        });

        tx.update(resRef, {
          estado: "confirmado",
          encargadoId: encargado.id,
          encargadoNombre: encargado.nombre,
          confirmadoEn: serverTimestamp(),
          actualizadoEn: serverTimestamp()
        });

        tx.set(
          dispRef,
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

        return {
          ...target,
          estado: "confirmado",
          encargadoId: encargado.id,
          encargadoNombre: encargado.nombre
        };
      });
    },

    /**
     * Carga directa de reserva CONFIRMADA desde el Panel Comisión usando el mismo candado diario.
     */
    async crearReservaDirecta(payload, encargado) {
      if (!encargado || !encargado.id || !encargado.nombre) {
        throw new Error("Debés seleccionar un Encargado de Salón.");
      }

      const nuevaRef = doc(colReservas());
      const id = nuevaRef.id;
      const dispRef = doc(db, "disponibilidad", id);
      const diaRef = doc(db, "agenda_dias", payload.fecha);

      const semillaPrevios = await leerConfirmadosPreviosDelDia(payload.fecha);

      return await runTransaction(db, async (tx) => {
        const diaSnap = await tx.get(diaRef);
        const confirmadosDia = diaSnap.exists()
          ? diaSnap.data().confirmados || []
          : semillaPrevios;

        const conflicto = confirmadosDia.find((ev) =>
          haySuperposicion(payload.horaInicio, payload.horaFin, ev.horaInicio, ev.horaFin)
        );

        if (conflicto) {
          const err = new Error(
            `Conflicto horario: ya existe una reserva confirmada de ${formatHoraVisible(conflicto.horaInicio)} a ${formatHoraVisible(conflicto.horaFin)} hs (${conflicto.responsableNombre}).`
          );
          err.code = "CONFLICTO_HORARIO";
          throw err;
        }

        const etiquetaPublica = computeEtiquetaPublica({
          tipoUso: payload.tipoUso,
          tituloPublico: payload.tituloPublico,
          mostrarTituloPublico: payload.mostrarTituloPublico,
          estado: "confirmado"
        });

        tx.set(diaRef, {
          fecha: payload.fecha,
          confirmados: [
            ...confirmadosDia,
            {
              id,
              horaInicio: payload.horaInicio,
              horaFin: payload.horaFin,
              responsableNombre: payload.responsableNombre
            }
          ],
          actualizadoEn: serverTimestamp()
        });

        tx.set(nuevaRef, {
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

        tx.set(dispRef, {
          fecha: payload.fecha,
          horaInicio: payload.horaInicio,
          horaFin: payload.horaFin,
          estado: "confirmado",
          tipoUso: payload.tipoUso,
          etiquetaPublica,
          creadoEn: serverTimestamp()
        });

        return {
          id,
          ...payload,
          estado: "confirmado",
          encargadoId: encargado.id,
          encargadoNombre: encargado.nombre
        };
      });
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
     * Conserva el historial en `reservas`, libera `disponibilidad` y quita el bloqueo de `agenda_dias`.
     */
    async rechazarOCancelarReserva(reservaId, estadoFinal = "rechazado", motivo = "") {
      const resRef = doc(db, "reservas", reservaId);
      const dispRef = doc(db, "disponibilidad", reservaId);

      const preSnap = await getDoc(resRef);
      if (!preSnap.exists()) return;

      const fecha = preSnap.data().fecha;
      const diaRef = doc(db, "agenda_dias", fecha);
      const semillaPrevios = await leerConfirmadosPreviosDelDia(fecha);

      await runTransaction(db, async (tx) => {
        const [resSnap, diaSnap] = await Promise.all([tx.get(resRef), tx.get(diaRef)]);
        if (!resSnap.exists()) return;

        const actual = resSnap.data();

        tx.update(resRef, {
          estado: estadoFinal,
          motivoCancelacion: motivo || "",
          actualizadoEn: serverTimestamp()
        });

        tx.delete(dispRef);

        if (actual.estado === "confirmado" || diaSnap.exists()) {
          const base = diaSnap.exists() ? diaSnap.data().confirmados || [] : semillaPrevios;
          const filtrados = base.filter((ev) => ev.id !== reservaId);
          tx.set(diaRef, {
            fecha,
            confirmados: filtrados,
            actualizadoEn: serverTimestamp()
          });
        }
      });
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