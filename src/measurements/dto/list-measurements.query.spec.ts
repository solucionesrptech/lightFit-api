import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DEFAULT_MEASUREMENTS_LIMIT,
  DEFAULT_MEASUREMENTS_OFFSET,
  ListMeasurementsQueryDto,
  parseQueryInt,
} from './list-measurements.query';

describe('ListMeasurementsQueryDto', () => {
  it('parseQueryInt acepta enteros string y number', () => {
    expect(parseQueryInt('20')).toBe(20);
    expect(parseQueryInt(0)).toBe(0);
    expect(parseQueryInt(undefined)).toBeUndefined();
    expect(parseQueryInt('')).toBeUndefined();
  });

  it('parseQueryInt rechaza decimales y no-enteros', () => {
    expect(Number.isNaN(parseQueryInt('1.5'))).toBe(true);
    expect(Number.isNaN(parseQueryInt('20abc'))).toBe(true);
    expect(Number.isNaN(parseQueryInt(1.2))).toBe(true);
    expect(Number.isNaN(parseQueryInt('NaN'))).toBe(true);
  });

  async function validateQuery(
    input: Record<string, unknown>,
  ): Promise<{ ok: boolean; dto: ListMeasurementsQueryDto }> {
    const dto = plainToInstance(ListMeasurementsQueryDto, input);
    const errors = await validate(dto);
    return { ok: errors.length === 0, dto };
  }

  it('ausente → undefined (defaults en controller)', async () => {
    const { ok, dto } = await validateQuery({});
    expect(ok).toBe(true);
    expect(dto.limit).toBeUndefined();
    expect(dto.offset).toBeUndefined();
    expect(dto.limit ?? DEFAULT_MEASUREMENTS_LIMIT).toBe(20);
    expect(dto.offset ?? DEFAULT_MEASUREMENTS_OFFSET).toBe(0);
  });

  it('acepta limit y offset válidos', async () => {
    const { ok, dto } = await validateQuery({ limit: '50', offset: '10' });
    expect(ok).toBe(true);
    expect(dto.limit).toBe(50);
    expect(dto.offset).toBe(10);
  });

  it('rechaza limit=0, limit>50, negativos y decimales', async () => {
    expect((await validateQuery({ limit: '0' })).ok).toBe(false);
    expect((await validateQuery({ limit: '51' })).ok).toBe(false);
    expect((await validateQuery({ limit: '-1' })).ok).toBe(false);
    expect((await validateQuery({ limit: '1.5' })).ok).toBe(false);
    expect((await validateQuery({ offset: '-1' })).ok).toBe(false);
    expect((await validateQuery({ offset: '2.0' })).ok).toBe(false);
  });
});
