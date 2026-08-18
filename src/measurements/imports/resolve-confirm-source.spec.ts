import { MeasurementSource } from '@prisma/client';
import { resolveConfirmSource } from './resolve-confirm-source';

describe('resolveConfirmSource', () => {
  it('usa detectedSource ZEPP_LIFE', () => {
    expect(
      resolveConfirmSource({
        detectedSource: MeasurementSource.ZEPP_LIFE,
        templateKey: 'UNKNOWN',
      }),
    ).toBe(MeasurementSource.ZEPP_LIFE);
  });

  it('deriva Zepp desde template si detectedSource es null', () => {
    expect(
      resolveConfirmSource({
        detectedSource: null,
        templateKey: 'XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE',
      }),
    ).toBe(MeasurementSource.ZEPP_LIFE);
  });

  it('deriva Mi Fitness desde template', () => {
    expect(
      resolveConfirmSource({
        detectedSource: null,
        templateKey: 'XIAOMI_S400_MI_FITNESS',
      }),
    ).toBe(MeasurementSource.XIAOMI_S400);
  });

  it('UNKNOWN/null → null (nunca MANUAL)', () => {
    expect(
      resolveConfirmSource({
        detectedSource: null,
        templateKey: 'UNKNOWN',
      }),
    ).toBeNull();
    expect(
      resolveConfirmSource({
        detectedSource: MeasurementSource.MANUAL,
        templateKey: 'UNKNOWN',
      }),
    ).toBeNull();
  });
});
