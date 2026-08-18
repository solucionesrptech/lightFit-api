import { Global, Module } from '@nestjs/common';
import { DisabledOcrProvider } from './disabled-ocr.provider';
import { GeminiOcrProvider } from './gemini-ocr.provider';
import { OCR_PROVIDER } from './ocr.tokens';
import type { OcrProvider } from './ocr-provider';

function createOcrProvider(): OcrProvider {
  const provider = process.env.OCR_PROVIDER?.trim();
  if (provider === 'gemini') {
    return new GeminiOcrProvider();
  }
  return new DisabledOcrProvider();
}

@Global()
@Module({
  providers: [
    {
      provide: OCR_PROVIDER,
      useFactory: createOcrProvider,
    },
  ],
  exports: [OCR_PROVIDER],
})
export class OcrModule {}
