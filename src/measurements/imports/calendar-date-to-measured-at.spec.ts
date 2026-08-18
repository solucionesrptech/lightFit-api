import { calendarDateToMeasuredAtUtcNoon } from './calendar-date-to-measured-at';

describe('calendarDateToMeasuredAtUtcNoon', () => {
  it('conserva el día calendario en UTC noon', () => {
    const measuredAt = calendarDateToMeasuredAtUtcNoon('2026-07-09');
    expect(measuredAt.toISOString()).toBe('2026-07-09T12:00:00.000Z');
  });
});
