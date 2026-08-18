import { MeasurementSource } from '@prisma/client';
import { mapTemplateToDetectedSource } from './detected-source.mapper';

describe('mapTemplateToDetectedSource', () => {
  it('mapea Mi Fitness a XIAOMI_S400', () => {
    expect(mapTemplateToDetectedSource('XIAOMI_S400_MI_FITNESS')).toBe(
      MeasurementSource.XIAOMI_S400,
    );
  });

  it('mapea Zepp Life a ZEPP_LIFE', () => {
    expect(
      mapTemplateToDetectedSource('XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE'),
    ).toBe(MeasurementSource.ZEPP_LIFE);
  });

  it('UNKNOWN → null', () => {
    expect(mapTemplateToDetectedSource('UNKNOWN')).toBeNull();
  });
});
