import { MeasurementSource } from '@prisma/client';
import type { MeasurementTemplateKey } from './parsing/measurement-parser.types';

/**
 * Mapea plantilla de parseo → enum Prisma MeasurementSource.
 * Zepp / UNKNOWN no se fuerzan a XIAOMI_S400 (origen incorrecto).
 */
export function mapTemplateToDetectedSource(
  templateKey: MeasurementTemplateKey,
): MeasurementSource | null {
  if (templateKey === 'XIAOMI_S400_MI_FITNESS') {
    return MeasurementSource.XIAOMI_S400;
  }
  if (templateKey === 'XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE') {
    return MeasurementSource.ZEPP_LIFE;
  }
  return null;
}
