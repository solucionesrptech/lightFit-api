import { ImportJobStatus } from '@prisma/client';
import type { ParsedMeasurement } from './parsing/measurement-parser.types';
import { resolvePostParseStatus } from './process-status.policy';

function baseParsed(
  overrides: Partial<ParsedMeasurement> = {},
): ParsedMeasurement {
  return {
    template: {
      key: 'XIAOMI_S400_MI_FITNESS',
      brand: 'XIAOMI',
      scaleModel: null,
      sourceApp: 'MI_FITNESS',
    },
    measurementDate: '2026-07-15',
    metrics: {
      weightKg: 70,
      bmi: 22,
      bodyFatPercent: 20,
      muscleMassKg: 50,
      bodyWaterPercent: 55,
      proteinPercent: 16,
      boneMassKg: 3,
      visceralFatLevel: 8,
      basalMetabolismKcal: 1500,
      bodyAgeYears: 30,
    },
    warnings: [],
    fieldsNeedingReview: [],
    sourceText: 'x',
    ...overrides,
  };
}

describe('resolvePostParseStatus', () => {
  it('PARSED cuando plantilla conocida sin warnings ni review', () => {
    expect(resolvePostParseStatus(baseParsed())).toBe(ImportJobStatus.PARSED);
  });

  it('NEEDS_REVIEW si plantilla UNKNOWN', () => {
    expect(
      resolvePostParseStatus(
        baseParsed({
          template: {
            key: 'UNKNOWN',
            brand: 'UNKNOWN',
            scaleModel: null,
            sourceApp: 'UNKNOWN',
          },
        }),
      ),
    ).toBe(ImportJobStatus.NEEDS_REVIEW);
  });

  it('NEEDS_REVIEW si hay warnings', () => {
    expect(
      resolvePostParseStatus(
        baseParsed({ warnings: ['OUT_OF_RANGE:weightKg'] }),
      ),
    ).toBe(ImportJobStatus.NEEDS_REVIEW);
  });

  it('NEEDS_REVIEW si hay fieldsNeedingReview', () => {
    expect(
      resolvePostParseStatus(
        baseParsed({ fieldsNeedingReview: ['bodyFatPercent'] }),
      ),
    ).toBe(ImportJobStatus.NEEDS_REVIEW);
  });
});
