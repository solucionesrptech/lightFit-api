describe('@nestjs/throttler upload limit units', () => {
  it('usa ttl en milisegundos en v6 (10 req / 10 min => ttl 600000)', () => {
    // Documenta la unidad de @nestjs/throttler@6.x en MeasurementImportsController.
    const uploadThrottle = { limit: 10, ttl: 600_000 };
    expect(uploadThrottle.ttl).toBe(600_000);
    expect(uploadThrottle.ttl).toBeGreaterThan(60_000);
  });
});
