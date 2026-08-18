import { ImportJobStatus } from '@prisma/client';

export type JobLike = {
  id: string;
  status: ImportJobStatus;
  createdAt: Date;
};

export type DuplicateJobDecision =
  | {
      kind: 'reuse';
      job: JobLike;
      alreadyProcessed: boolean;
    }
  | { kind: 'create' };

const OPEN_STATUSES = new Set<ImportJobStatus>([
  ImportJobStatus.UPLOADED,
  ImportJobStatus.PROCESSING,
  ImportJobStatus.PARSED,
  ImportJobStatus.NEEDS_REVIEW,
]);

/**
 * Jobs cuyo OCR/parse ya terminó (el cliente debe GET preview, no POST /process).
 * UPLOADED / PROCESSING → alreadyProcessed false.
 */
function isAlreadyProcessedStatus(status: ImportJobStatus): boolean {
  return (
    status === ImportJobStatus.PARSED ||
    status === ImportJobStatus.NEEDS_REVIEW ||
    status === ImportJobStatus.CONFIRMED
  );
}

/**
 * Política de jobs ante imagen activa duplicada (Etapa 2).
 * Orden: job abierto → CONFIRMED → crear nuevo (FAILED/REJECTED o sin job).
 */
export function decideDuplicateJobAction(
  jobs: JobLike[],
): DuplicateJobDecision {
  const sorted = [...jobs].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );

  const open = sorted.find((job) => OPEN_STATUSES.has(job.status));
  if (open) {
    return {
      kind: 'reuse',
      job: open,
      alreadyProcessed: isAlreadyProcessedStatus(open.status),
    };
  }

  const confirmed = sorted.find(
    (job) => job.status === ImportJobStatus.CONFIRMED,
  );
  if (confirmed) {
    return { kind: 'reuse', job: confirmed, alreadyProcessed: true };
  }

  return { kind: 'create' };
}
