export type OcrReadInput = {
  image: Buffer;
  mimeType: string;
};

/**
 * Resultado crudo del OCR. La normalización de métricas es responsabilidad del parser (Etapa 2).
 */
export type OcrResult = {
  provider: string;
  rawText: string | null;
  /** Respuesta cruda serializable; no asumir formato de parser. */
  providerPayload: unknown;
  /** null si no hay valor usable; si existe, está en [0, 1]. */
  confidence: number | null;
};

export interface OcrProvider {
  readonly name: string;
  read(input: OcrReadInput): Promise<OcrResult>;
}
