import { Global, Module, OnModuleInit } from '@nestjs/common';
import { LocalStorageProvider } from './local-storage.provider';
import { STORAGE_PROVIDER } from './storage.tokens';
import type { StorageProvider } from './storage-provider';

@Global()
@Module({
  providers: [
    LocalStorageProvider,
    {
      provide: STORAGE_PROVIDER,
      useExisting: LocalStorageProvider,
    },
  ],
  exports: [STORAGE_PROVIDER, LocalStorageProvider],
})
export class StorageModule implements OnModuleInit {
  constructor(private readonly local: LocalStorageProvider) {}

  onModuleInit(): void {
    const provider: StorageProvider = this.local;
    if (process.env.NODE_ENV === 'production' && provider.kind === 'LOCAL') {
      throw new Error(
        'Storage LOCAL no está permitido en producción. Configure un proveedor persistente cuando esté disponible.',
      );
    }
  }
}
