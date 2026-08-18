import { MeasurementSource } from '@prisma/client';
import { mapTemplateToDetectedSource } from './detected-source.mapper';

/**
 * Resuelve la fuente definitiva para confirmar.
 * Nunca convierte UNKNOWN/null en MANUAL.
 */
export function resolveConfirmSource(input: {
  detectedSource: MeasurementSource | null;
  templateKey: string | null | undefined;
}): MeasurementSource | null {
  if (
    input.detectedSource === MeasurementSource.XIAOMI_S400 ||
    input.detectedSource === MeasurementSource.ZEPP_LIFE
  ) {
    return input.detectedSource;
  }

  if (
    input.templateKey === 'XIAOMI_S400_MI_FITNESS' ||
    input.templateKey === 'XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE'
  ) {
    return mapTemplateToDetectedSource(input.templateKey);
  }

  return null;
}
