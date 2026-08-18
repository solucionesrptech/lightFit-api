import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { BarcodeProductDto } from './dto/nutrition.dto';

const OFF_BASE_URL = 'https://world.openfoodfacts.org/api/v2/product';
const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_es',
  'brands',
  'serving_size',
  'nutriments',
].join(',');
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8_000;
const USER_AGENT = 'LightFit/1.0 (nutrition; local-dev)';

type CacheEntry = {
  storedAt: number;
  product: BarcodeProductDto | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readFiniteNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

function roundNutrition(value: number): number {
  return Math.round(value * 10) / 10;
}

@Injectable()
export class OpenFoodFactsClient {
  private readonly fetchFn: typeof fetch = fetch.bind(globalThis);
  private readonly nowFn: () => number = Date.now;
  private readonly cache = new Map<string, CacheEntry>();

  async lookupBarcode(code: string): Promise<BarcodeProductDto | null> {
    const barcode = code.trim();
    const cached = this.cache.get(barcode);
    const now = this.nowFn();
    if (cached && now - cached.storedAt < CACHE_TTL_MS) {
      return cached.product;
    }

    const url = `${OFF_BASE_URL}/${encodeURIComponent(barcode)}?fields=${OFF_FIELDS}&cc=cl&lc=es`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: controller.signal,
      });
      if (response.status === 404) {
        this.cache.set(barcode, { storedAt: now, product: null });
        return null;
      }
      if (!response.ok) {
        throw new ServiceUnavailableException({
          code: 'BARCODE_LOOKUP_FAILED',
          message: 'No se pudo consultar el código de barras',
        });
      }
      const payload: unknown = await response.json();
      const product = mapOffProduct(barcode, payload);
      this.cache.set(barcode, { storedAt: now, product });
      return product;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }
      throw new ServiceUnavailableException({
        code: 'BARCODE_LOOKUP_FAILED',
        message: 'No se pudo consultar el código de barras',
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

export function mapOffProduct(
  barcode: string,
  payload: unknown,
): BarcodeProductDto | null {
  if (!isRecord(payload)) {
    return null;
  }
  if (payload.status === 0) {
    return null;
  }
  if (!isRecord(payload.product)) {
    return null;
  }

  const product = payload.product;
  const nutriments = isRecord(product.nutriments) ? product.nutriments : {};
  const nameEs =
    typeof product.product_name_es === 'string'
      ? product.product_name_es.trim()
      : '';
  const name =
    typeof product.product_name === 'string' ? product.product_name.trim() : '';
  const resolvedName = nameEs || name;
  if (resolvedName.length === 0) {
    return null;
  }

  const brands =
    typeof product.brands === 'string' && product.brands.trim().length > 0
      ? product.brands.trim()
      : null;
  const servingSize =
    typeof product.serving_size === 'string' &&
    product.serving_size.trim().length > 0
      ? product.serving_size.trim()
      : null;

  const kcalPer100g = readKcal(nutriments, 'energy-kcal_100g', 'energy_100g');
  const proteinGPer100g = readFiniteNumber(nutriments['proteins_100g']);
  const kcalPerServing = readKcal(
    nutriments,
    'energy-kcal_serving',
    'energy_serving',
  );
  const proteinGPerServing = readFiniteNumber(nutriments['proteins_serving']);

  return {
    barcode:
      typeof product.code === 'string' && product.code.trim().length > 0
        ? product.code.trim()
        : barcode,
    name: resolvedName,
    brands,
    kcalPer100g: kcalPer100g === null ? null : Math.round(kcalPer100g),
    proteinGPer100g:
      proteinGPer100g === null ? null : roundNutrition(proteinGPer100g),
    servingSize,
    kcalPerServing: kcalPerServing === null ? null : Math.round(kcalPerServing),
    proteinGPerServing:
      proteinGPerServing === null ? null : roundNutrition(proteinGPerServing),
  };
}

function readKcal(
  nutriments: Record<string, unknown>,
  kcalKey: string,
  kjKey: string,
): number | null {
  const kcal = readFiniteNumber(nutriments[kcalKey]);
  if (kcal !== null) {
    return kcal;
  }
  const kj = readFiniteNumber(nutriments[kjKey]);
  if (kj === null) {
    return null;
  }
  return kj / 4.184;
}
