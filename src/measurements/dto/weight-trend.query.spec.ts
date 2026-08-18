import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DEFAULT_WEIGHT_TREND_LIMIT,
  WeightTrendQueryDto,
} from './weight-trend.query';

describe('WeightTrendQueryDto', () => {
  async function validateQuery(
    input: Record<string, unknown>,
  ): Promise<{ ok: boolean; dto: WeightTrendQueryDto }> {
    const dto = plainToInstance(WeightTrendQueryDto, input);
    const errors = await validate(dto);
    return { ok: errors.length === 0, dto };
  }

  it('ausente → undefined (default 30 en controller)', async () => {
    const { ok, dto } = await validateQuery({});
    expect(ok).toBe(true);
    expect(dto.limit).toBeUndefined();
    expect(dto.limit ?? DEFAULT_WEIGHT_TREND_LIMIT).toBe(30);
  });

  it('acepta limit válidos 2..100', async () => {
    expect((await validateQuery({ limit: '2' })).ok).toBe(true);
    expect((await validateQuery({ limit: '30' })).dto.limit).toBe(30);
    expect((await validateQuery({ limit: '100' })).ok).toBe(true);
  });

  it('rechaza 0, 1, negativos, 101, decimales, texto y parciales', async () => {
    expect((await validateQuery({ limit: '0' })).ok).toBe(false);
    expect((await validateQuery({ limit: '1' })).ok).toBe(false);
    expect((await validateQuery({ limit: '-1' })).ok).toBe(false);
    expect((await validateQuery({ limit: '101' })).ok).toBe(false);
    expect((await validateQuery({ limit: '1.5' })).ok).toBe(false);
    expect((await validateQuery({ limit: 'abc' })).ok).toBe(false);
    expect((await validateQuery({ limit: '30abc' })).ok).toBe(false);
    expect((await validateQuery({ limit: 'NaN' })).ok).toBe(false);
  });
});
