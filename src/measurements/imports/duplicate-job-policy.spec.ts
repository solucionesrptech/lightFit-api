import { ImportJobStatus } from '@prisma/client';
import { decideDuplicateJobAction } from './duplicate-job-policy';

function job(
  id: string,
  status: ImportJobStatus,
  createdAt: Date,
): { id: string; status: ImportJobStatus; createdAt: Date } {
  return { id, status, createdAt };
}

describe('decideDuplicateJobAction', () => {
  const t1 = new Date('2026-01-01T00:00:00Z');
  const t2 = new Date('2026-01-02T00:00:00Z');

  it('reutiliza job abierto más reciente', () => {
    const decision = decideDuplicateJobAction([
      job('a', ImportJobStatus.UPLOADED, t1),
      job('b', ImportJobStatus.PROCESSING, t2),
    ]);
    expect(decision.kind).toBe('reuse');
    if (decision.kind === 'reuse') {
      expect(decision.job.id).toBe('b');
      expect(decision.alreadyProcessed).toBe(false);
    }
  });

  it('UPLOADED → alreadyProcessed false', () => {
    const decision = decideDuplicateJobAction([
      job('u', ImportJobStatus.UPLOADED, t1),
    ]);
    expect(decision).toEqual({
      kind: 'reuse',
      job: job('u', ImportJobStatus.UPLOADED, t1),
      alreadyProcessed: false,
    });
  });

  it('PROCESSING → alreadyProcessed false', () => {
    const decision = decideDuplicateJobAction([
      job('p', ImportJobStatus.PROCESSING, t1),
    ]);
    expect(decision.kind).toBe('reuse');
    if (decision.kind === 'reuse') {
      expect(decision.alreadyProcessed).toBe(false);
    }
  });

  it('PARSED → alreadyProcessed true', () => {
    const decision = decideDuplicateJobAction([
      job('p', ImportJobStatus.PARSED, t1),
    ]);
    expect(decision.kind).toBe('reuse');
    if (decision.kind === 'reuse') {
      expect(decision.alreadyProcessed).toBe(true);
    }
  });

  it('NEEDS_REVIEW → alreadyProcessed true', () => {
    const decision = decideDuplicateJobAction([
      job('n', ImportJobStatus.NEEDS_REVIEW, t1),
    ]);
    expect(decision.kind).toBe('reuse');
    if (decision.kind === 'reuse') {
      expect(decision.alreadyProcessed).toBe(true);
    }
  });

  it('reutiliza CONFIRMED con alreadyProcessed', () => {
    const decision = decideDuplicateJobAction([
      job('c', ImportJobStatus.CONFIRMED, t1),
      job('f', ImportJobStatus.FAILED, t2),
    ]);
    expect(decision.kind).toBe('reuse');
    if (decision.kind === 'reuse') {
      expect(decision.job.id).toBe('c');
      expect(decision.alreadyProcessed).toBe(true);
    }
  });

  it('crea nuevo cuando solo FAILED/REJECTED', () => {
    expect(
      decideDuplicateJobAction([
        job('f', ImportJobStatus.FAILED, t1),
        job('r', ImportJobStatus.REJECTED, t2),
      ]),
    ).toEqual({ kind: 'create' });
  });

  it('crea nuevo sin jobs', () => {
    expect(decideDuplicateJobAction([])).toEqual({ kind: 'create' });
  });

  it('prioriza abierto sobre CONFIRMED', () => {
    const decision = decideDuplicateJobAction([
      job('c', ImportJobStatus.CONFIRMED, t2),
      job('u', ImportJobStatus.NEEDS_REVIEW, t1),
    ]);
    expect(decision.kind).toBe('reuse');
    if (decision.kind === 'reuse') {
      expect(decision.job.id).toBe('u');
      expect(decision.alreadyProcessed).toBe(true);
    }
  });
});
