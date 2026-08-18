export type StorageKind = 'LOCAL' | 'R2';

export type StoragePutParams = {
  key: string;
  body: Buffer;
  contentType: string;
};

export interface StorageProvider {
  readonly kind: StorageKind;
  put(params: StoragePutParams): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}
