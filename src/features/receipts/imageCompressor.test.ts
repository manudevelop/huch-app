import { describe, expect, it } from 'vitest';
import {
  MAX_INPUT_RECEIPT_BYTES,
  MAX_OUTPUT_RECEIPT_BYTES,
  MAX_RECEIPT_EDGE_PX,
  computeTargetDimensions,
  createImageCompressor,
  validateReceiptInput,
  type ImageRasterAdapter,
} from './imageCompressor';

describe('imageCompressor', () => {
  it('valida tipo MIME image/*, contenido no vacío y límite máximo de 15 MB', () => {
    expect(() =>
      validateReceiptInput(new Blob(['pdf'], { type: 'application/pdf' })),
    ).toThrow(/imagen/i);

    expect(() =>
      validateReceiptInput(new Blob([], { type: 'image/jpeg' })),
    ).toThrow(/vacío/i);

    const oversized = {
      type: 'image/jpeg',
      size: MAX_INPUT_RECEIPT_BYTES + 1,
    } as Blob;
    expect(() => validateReceiptInput(oversized)).toThrow(/15 MB/i);

    expect(() =>
      validateReceiptInput(new Blob([new Uint8Array(1024)], { type: 'image/png' })),
    ).not.toThrow();
  });

  it('calcula dimensiones proporcionales con tope de 1600 px sin agrandar imágenes pequeñas', () => {
    expect(computeTargetDimensions(4000, 3000, MAX_RECEIPT_EDGE_PX)).toEqual({
      width: 1600,
      height: 1200,
    });
    expect(computeTargetDimensions(2000, 4000, MAX_RECEIPT_EDGE_PX)).toEqual({
      width: 800,
      height: 1600,
    });
    expect(computeTargetDimensions(1024, 768, MAX_RECEIPT_EDGE_PX)).toEqual({
      width: 1024,
      height: 768,
    });
  });

  it('reduce calidad iterativamente hasta cumplir el objetivo compacto en image/webp', async () => {
    const attempts: Array<{ width: number; height: number; mimeType: string; quality: number }> = [];
    const adapter: ImageRasterAdapter = {
      async decode() {
        return { width: 3200, height: 2400, release() {} };
      },
      async encode(_source, width, height, mimeType, quality) {
        attempts.push({ width, height, mimeType, quality });
        // Simula tamaño decreciente según calidad
        const size = quality >= 0.8 ? 380_000 : 190_000;
        return {
          bytes: new Uint8Array(size).fill(42),
          mimeType,
        };
      },
    };

    const compressor = createImageCompressor(adapter);
    const input = new Blob([new Uint8Array(500_000)], { type: 'image/jpeg' });
    const result = await compressor.compress(input);

    expect(result.mimeType).toBe('image/webp');
    expect(result.width).toBe(1600);
    expect(result.height).toBe(1200);
    expect(result.bytes.byteLength).toBe(190_000);
    expect(attempts).toHaveLength(2);
    expect(attempts[0].quality).toBeGreaterThan(attempts[1].quality);
  });

  it('hace fallback automático a image/jpeg cuando el navegador no soporta exportar image/webp', async () => {
    const adapter: ImageRasterAdapter = {
      async decode() {
        return { width: 1200, height: 900, release() {} };
      },
      async encode(_source, _width, _height, mimeType) {
        if (mimeType === 'image/webp') {
          // Navegadores sin WebP devuelven image/png
          return {
            bytes: new Uint8Array(400_000),
            mimeType: 'image/png',
          };
        }
        return {
          bytes: new Uint8Array(140_000).fill(7),
          mimeType: 'image/jpeg',
        };
      },
    };

    const compressor = createImageCompressor(adapter);
    const result = await compressor.compress(
      new Blob([new Uint8Array(200_000)], { type: 'image/png' }),
    );

    expect(result.mimeType).toBe('image/jpeg');
    expect(result.width).toBe(1200);
    expect(result.height).toBe(900);
    expect(result.bytes.byteLength).toBe(140_000);
  });

  it('reduce escala adicionalmente si supera 512 KB y rechaza si sigue excediendo el tope', async () => {
    const tooLargeAdapter: ImageRasterAdapter = {
      async decode() {
        return { width: 3000, height: 2000, release() {} };
      },
      async encode(_source, _width, _height, mimeType) {
        return {
          bytes: new Uint8Array(MAX_OUTPUT_RECEIPT_BYTES + 1024),
          mimeType,
        };
      },
    };

    const compressor = createImageCompressor(tooLargeAdapter);
    await expect(
      compressor.compress(new Blob([new Uint8Array(10_000)], { type: 'image/jpeg' })),
    ).rejects.toThrow(/512 KB/i);
  });
});
