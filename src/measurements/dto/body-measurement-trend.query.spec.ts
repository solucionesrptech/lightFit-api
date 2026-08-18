import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BodyMeasurementTrendQueryDto } from './body-measurement-trend.query';

describe('BodyMeasurementTrendQueryDto', () => {
  async function validateQuery(
    input: Record<string, unknown>,
  ): Promise<{ ok: boolean; dto: BodyMeasurementTrendQueryDto }> {
    const dto = plainToInstance(BodyMeasurementTrendQueryDto, input);
    const errors = await validate(dto);
    return { ok: errors.length === 0, dto };
  }

  it('acepta period y metric válidos', async () => {
    const { ok, dto } = await validateQuery({
      period: 'month',
      metric: 'weightKg',
    });
    expect(ok).toBe(true);
    expect(dto.period).toBe('month');
    expect(dto.metric).toBe('weightKg');
  });

  it('rechaza period o metric inválidos / ausentes', async () => {
    expect((await validateQuery({})).ok).toBe(false);
    expect((await validateQuery({ period: 'month' })).ok).toBe(false);
    expect(
      (await validateQuery({ period: 'day', metric: 'weightKg' })).ok,
    ).toBe(false);
    expect((await validateQuery({ period: 'month', metric: 'bmi' })).ok).toBe(
      false,
    );
  });
});
