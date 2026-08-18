import { mapOffProduct } from './open-food-facts.client';

describe('mapOffProduct', () => {
  it('mapea nombre en español y kcal/100 g', () => {
    const product = mapOffProduct('7800000000000', {
      status: 1,
      product: {
        code: '7800000000000',
        product_name: 'Yogurt',
        product_name_es: 'Yogur natural',
        brands: 'Soprole',
        serving_size: '125 g',
        nutriments: {
          'energy-kcal_100g': 61,
          proteins_100g: 3.8,
          'energy-kcal_serving': 76,
          proteins_serving: 4.8,
        },
      },
    });
    expect(product).toEqual({
      barcode: '7800000000000',
      name: 'Yogur natural',
      brands: 'Soprole',
      kcalPer100g: 61,
      proteinGPer100g: 3.8,
      servingSize: '125 g',
      kcalPerServing: 76,
      proteinGPerServing: 4.8,
    });
  });

  it('status 0 → null', () => {
    expect(mapOffProduct('1', { status: 0 })).toBeNull();
  });
});
