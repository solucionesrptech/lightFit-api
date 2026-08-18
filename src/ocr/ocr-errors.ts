export type OcrErrorCode =
  | 'OCR_TIMEOUT'
  | 'OCR_HTTP_ERROR'
  | 'OCR_QUOTA_EXCEEDED'
  | 'OCR_MODEL_UNAVAILABLE'
  | 'OCR_INVALID_RESPONSE'
  | 'OCR_EMPTY_TEXT'
  | 'OCR_CONFIG'
  | 'OCR_NOT_CONFIGURED';

export class OcrError extends Error {
  readonly code: OcrErrorCode;

  constructor(code: OcrErrorCode, message: string) {
    super(message);
    this.name = 'OcrError';
    this.code = code;
  }
}
