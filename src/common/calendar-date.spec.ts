import {
  addDaysIso,
  calendarDateInTimeZone,
  mondayOfWeek,
  utcDateToIsoDate,
} from './calendar-date';

describe('calendar-date', () => {
  it('lunes de la semana (lunes=inicio)', () => {
    expect(mondayOfWeek('2026-08-17')).toBe('2026-08-17');
    expect(mondayOfWeek('2026-08-19')).toBe('2026-08-17');
    expect(mondayOfWeek('2026-08-23')).toBe('2026-08-17');
    expect(addDaysIso('2026-08-17', 1)).toBe('2026-08-18');
  });

  it('fecha calendario en America/Santiago', () => {
    const instant = new Date('2026-08-17T04:00:00.000Z');
    expect(calendarDateInTimeZone(instant, 'America/Santiago')).toBe(
      '2026-08-17',
    );
  });

  it('UTC date → ISO date only', () => {
    expect(utcDateToIsoDate(new Date('2026-08-17T00:00:00.000Z'))).toBe(
      '2026-08-17',
    );
  });
});
