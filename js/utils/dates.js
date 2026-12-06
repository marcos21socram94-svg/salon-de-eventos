/**
 * Utilidades de fechas, horarios, calendario mensual y detección de superposiciones.
 * Todas las fechas se manejan en formato local "YYYY-MM-DD" para evitar desfases UTC.
 */

export const MESES_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];

export const DIAS_SEMANA_CORTOS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export const DIAS_SEMANA_LARGOS = [
  "Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"
];

/**
 * Devuelve la fecha local de hoy en formato "YYYY-MM-DD".
 */
export function getHoyISO() {
  const now = new Date();
  return formatDateISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Formatea año, mes (1-12) y día (1-31) como "YYYY-MM-DD".
 */
export function formatDateISO(year, month1Based, day) {
  const y = String(year);
  const m = String(month1Based).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Parsea "YYYY-MM-DD" a objeto Date en hora local (mediodía para evitar DST).
 */
export function parseDateISO(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

/**
 * Suma o resta días a una fecha ISO "YYYY-MM-DD".
 */
export function addDaysISO(iso, deltaDays) {
  const date = parseDateISO(iso);
  date.setDate(date.getDate() + deltaDays);
  return formatDateISO(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/**
 * Formatea una fecha ISO de forma amigable: "Sábado 14 de Marzo".
 */
export function formatFechaHumana(iso, incluirAnio = false) {
  if (!iso) return "";
  const date = parseDateISO(iso);
  const diaSemana = DIAS_SEMANA_LARGOS[date.getDay()];
  const dia = date.getDate();
  const mes = MESES_ES[date.getMonth()];
  return incluirAnio
    ? `${diaSemana} ${dia} de ${mes} de ${date.getFullYear()}`
    : `${diaSemana} ${dia} de ${mes}`;
}

/**
 * Formatea una fecha corta: "14/03/2026".
 */
export function formatFechaCorta(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Convierte "HH:MM" (incluso "24:00") a minutos desde medianoche.
 */
export function timeToMinutes(hhmm) {
  if (!hhmm) return 0;
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Convierte minutos desde medianoche a "HH:MM".
 */
export function minutesToTime(totalMin) {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Formatea una hora para mostrar al usuario ("24:00" -> "00:00").
 */
export function formatHoraVisible(hhmm) {
  return hhmm === "24:00" ? "00:00" : hhmm;
}

/**
 * Genera lista de opciones de hora en pasos de 30 minutos.
 * @param {number} startHour - ej. 8
 * @param {number} endHour - ej. 24
 * @param {boolean} isEndSelector - si true, incluye el cierre (24:00) y omite la primera media hora
 */
export function generarOpcionesHorario(startHour = 8, endHour = 24, isEndSelector = false) {
  const opciones = [];
  const startMin = startHour * 60 + (isEndSelector ? 30 : 0);
  const endMin = endHour * 60 - (isEndSelector ? 0 : 30);

  for (let m = startMin; m <= endMin; m += 30) {
    const value = minutesToTime(m);
    const label = value === "24:00" ? "00:00 (medianoche)" : `${value} hs`;
    opciones.push({ value, label });
  }
  return opciones;
}

/**
 * Verifica si dos franjas horarias [inicioA, finA) y [inicioB, finB) se superponen.
 * Eventos consecutivos (ej. 10:00-14:00 y 14:00-18:00) NO se superponen.
 */
export function haySuperposicion(inicioA, finA, inicioB, finB) {
  const a1 = timeToMinutes(inicioA);
  const a2 = timeToMinutes(finA);
  const b1 = timeToMinutes(inicioB);
  const b2 = timeToMinutes(finB);
  return a1 < b2 && a2 > b1;
}

/**
 * Busca eventos que se superponen en la misma fecha, excluyendo opcionalmente un ID.
 */
export function buscarConflictos(lista, fecha, horaInicio, horaFin, options = {}) {
  const { soloEstado = null, excluirId = null } = options;
  return lista.filter((item) => {
    if (!item || item.fecha !== fecha) return false;
    if (excluirId && item.id === excluirId) return false;
    if (soloEstado && item.estado !== soloEstado) return false;
    return haySuperposicion(horaInicio, horaFin, item.horaInicio, item.horaFin);
  });
}

/**
 * Calcula los huecos libres de un día en base a las reservas activas (confirmadas o pendientes).
 * Devuelve bloques de al menos `minDuracion` minutos.
 */
export function calcularFranjasLibres(eventosDelDia, apertura = 8, cierre = 24, minDuracion = 60) {
  const inicioDia = apertura * 60;
  const finDia = cierre * 60;

  // Solo consideramos confirmados como bloqueos estrictos; también devolvemos
  // si una franja libre coincide parcialmente con algún pendiente.
  const confirmados = eventosDelDia
    .filter((e) => e.estado === "confirmado")
    .map((e) => ({
      start: Math.max(inicioDia, timeToMinutes(e.horaInicio)),
      end: Math.min(finDia, timeToMinutes(e.horaFin))
    }))
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start);

  // Fusionar intervalos confirmados adyacentes/solapados
  const ocupados = [];
  for (const r of confirmados) {
    if (!ocupados.length || r.start > ocupados[ocupados.length - 1].end) {
      ocupados.push({ ...r });
    } else {
      ocupados[ocupados.length - 1].end = Math.max(ocupados[ocupados.length - 1].end, r.end);
    }
  }

  const libres = [];
  let cursor = inicioDia;
  for (const b of ocupados) {
    if (b.start - cursor >= minDuracion) {
      libres.push({
        horaInicio: minutesToTime(cursor),
        horaFin: minutesToTime(b.start)
      });
    }
    cursor = Math.max(cursor, b.end);
  }
  if (finDia - cursor >= minDuracion) {
    libres.push({
      horaInicio: minutesToTime(cursor),
      horaFin: minutesToTime(finDia)
    });
  }

  return libres;
}

/**
 * Construye la grilla de días de un mes (empezando en Lunes) para renderizar el calendario.
 */
export function construirGrillaMes(year, month0Based) {
  const primerDia = new Date(year, month0Based, 1);
  const ultimoDia = new Date(year, month0Based + 1, 0);
  const diasEnMes = ultimoDia.getDate();

  // Convertir getDay() (0=Dom..6=Sab) a índice Lunes=0..Dom=6
  const offsetInicio = (primerDia.getDay() + 6) % 7;

  const celdas = [];
  for (let i = 0; i < offsetInicio; i++) {
    celdas.push({ empty: true });
  }
  for (let d = 1; d <= diasEnMes; d++) {
    celdas.push({
      empty: false,
      day: d,
      iso: formatDateISO(year, month0Based + 1, d)
    });
  }
  while (celdas.length % 7 !== 0) {
    celdas.push({ empty: true });
  }
  return celdas;
}

/**
 * Devuelve un resumen de estado del día para colorear el calendario mensual.
 * Estados posibles: 'libre' | 'pendiente' | 'parcial' | 'completo'
 */
export function evaluarEstadoDia(eventosDelDia, apertura = 8, cierre = 24, minDuracion = 60) {
  if (!eventosDelDia || eventosDelDia.length === 0) return "libre";
  const confirmados = eventosDelDia.filter((e) => e.estado === "confirmado");
  const pendientes = eventosDelDia.filter((e) => e.estado === "pendiente");

  if (confirmados.length === 0 && pendientes.length > 0) {
    return "pendiente";
  }

  const libres = calcularFranjasLibres(eventosDelDia, apertura, cierre, minDuracion);
  if (libres.length === 0) {
    return "completo";
  }

  return "parcial";
}
