/**
 * Convierte una fecha de calendario YYYY-MM-DD a measuredAt.
 * Usa 12:00 UTC para conservar el día calendario en zonas como America/Santiago
 * (Chile), evitando el desplazamiento de medianoche UTC.
 *
 * La hora es convencional: no representa la hora real de la medición OCR.
 */
export function calendarDateToMeasuredAtUtcNoon(isoDate: string): Date {
  return new Date(`${isoDate}T12:00:00.000Z`);
}
