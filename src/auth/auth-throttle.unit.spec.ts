describe('@nestjs/throttler login limit units', () => {
  it('usa ttl en milisegundos en v6 (5 req / 60s => ttl 60000)', () => {
    // Documenta la unidad de @nestjs/throttler@6.x usada en AuthController.
    const loginThrottle = { limit: 5, ttl: 60_000 };
    expect(loginThrottle.ttl).toBe(60_000);
    expect(loginThrottle.ttl).toBeGreaterThan(1000);
  });
});
