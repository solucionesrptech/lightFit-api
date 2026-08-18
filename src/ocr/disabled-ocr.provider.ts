import { OcrError } from './ocr-errors';
import type { OcrProvider, OcrReadInput, OcrResult } from './ocr-provider';

/**
 * Proveedor cuando OCR_PROVIDER no está configurado.
 * El arranque de la API sigue OK; process falla de forma controlada.
 */
export class DisabledOcrProvider implements OcrProvider {
  readonly name = 'disabled';

  read(_input?: OcrReadInput): Promise<OcrResult> {
    void _input;
    return Promise.reject(
      new OcrError(
        'OCR_NOT_CONFIGURED',
        'El OCR no está configurado en el servidor',
      ),
    );
  }
}
