import {
  dateToIsoDateOnly,
  isBirthDateAgeInRange,
  isOnboardingComplete,
  parseIsoDateOnly,
} from './profile.utils';

describe('profile.utils', () => {
  describe('parseIsoDateOnly', () => {
    it('acepta YYYY-MM-DD válidas', () => {
      const d = parseIsoDateOnly('1990-05-15');
      expect(d).not.toBeNull();
      expect(dateToIsoDateOnly(d!)).toBe('1990-05-15');
    });

    it('rechaza fechas imposibles', () => {
      expect(parseIsoDateOnly('2026-02-31')).toBeNull();
      expect(parseIsoDateOnly('15-05-1990')).toBeNull();
    });
  });

  describe('isBirthDateAgeInRange', () => {
    const now = new Date('2026-08-12T15:00:00.000Z');

    it('acepta edad entre 13 y 100', () => {
      expect(
        isBirthDateAgeInRange(
          new Date('2000-01-01T00:00:00.000Z'),
          now,
          13,
          100,
        ),
      ).toBe(true);
      expect(
        isBirthDateAgeInRange(
          new Date('2013-08-12T00:00:00.000Z'),
          now,
          13,
          100,
        ),
      ).toBe(true);
    });

    it('rechaza menor de 13, mayor de 100 y fechas futuras', () => {
      expect(
        isBirthDateAgeInRange(
          new Date('2014-08-13T00:00:00.000Z'),
          now,
          13,
          100,
        ),
      ).toBe(false);
      expect(
        isBirthDateAgeInRange(
          new Date('1920-01-01T00:00:00.000Z'),
          now,
          13,
          100,
        ),
      ).toBe(false);
      expect(
        isBirthDateAgeInRange(
          new Date('2027-01-01T00:00:00.000Z'),
          now,
          13,
          100,
        ),
      ).toBe(false);
    });
  });

  describe('isOnboardingComplete', () => {
    it('exige birthDate, heightCm y primaryGoal; permite sex UNSPECIFIED implícito', () => {
      expect(
        isOnboardingComplete({
          birthDate: new Date('1990-01-01T00:00:00.000Z'),
          heightCm: 175,
          primaryGoal: 'LOSE_WEIGHT',
        }),
      ).toBe(true);

      expect(
        isOnboardingComplete({
          birthDate: null,
          heightCm: 175,
          primaryGoal: 'LOSE_WEIGHT',
        }),
      ).toBe(false);

      expect(
        isOnboardingComplete({
          birthDate: new Date('1990-01-01T00:00:00.000Z'),
          heightCm: null,
          primaryGoal: 'LOSE_WEIGHT',
        }),
      ).toBe(false);

      expect(
        isOnboardingComplete({
          birthDate: new Date('1990-01-01T00:00:00.000Z'),
          heightCm: 175,
          primaryGoal: null,
        }),
      ).toBe(false);
    });
  });
});
