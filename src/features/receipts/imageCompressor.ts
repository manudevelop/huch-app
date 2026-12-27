export const MAX_INPUT_RECEIPT_BYTES = 15 * 1024 * 1024; // 15 MB
export const TARGET_OUTPUT_RECEIPT_BYTES = 250 * 1024; // ~250 KB
export const MAX_OUTPUT_RECEIPT_BYTES = 512 * 1024; // 512 KB hard cap
export const MAX_RECEIPT_EDGE_PX = 1600;
const FALLBACK_EDGE_PX = 1200;
const QUALITY_STEPS = [0.82, 0.68, 0.55, 0.42] as const;

export type SupportedReceiptMime = 'image/webp' | 'image/jpeg';

export interface CompressedImage {
  bytes: Uint8Array;
  mimeType: SupportedReceiptMime;
  width: number;
  height: number;
}

export interface ImageCompressor {
  compress(file: Blob): Promise<CompressedImage>;
}

export interface DecodedRasterImage {
  width: number;
  height: number;
  source?: CanvasImageSource;
  release(): void;
}

export interface EncodedRasterResult {
  bytes: Uint8Array;
  mimeType: string;
}

export interface ImageRasterAdapter {
  decode(file: Blob): Promise<DecodedRasterImage>;
  encode(
    decoded: DecodedRasterImage,
    width: number,
    height: number,
    mimeType: SupportedReceiptMime,
    quality: number,
  ): Promise<EncodedRasterResult>;
}

export function validateReceiptInput(file: Blob): void {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Solo se permiten archivos de imagen para el ticket.');
  }
  if (file.size <= 0) {
    throw new Error('El archivo de imagen está vacío.');
  }
  if (file.size > MAX_INPUT_RECEIPT_BYTES) {
    throw new Error('La imagen supera el tamaño máximo permitido de 15 MB.');
  }
}

export function computeTargetDimensions(
  width: number,
  height: number,
  maxEdge: number = MAX_RECEIPT_EDGE_PX,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    throw new Error('Las dimensiones de la imagen no son válidas.');
  }
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function encodeWithPreferredFormat(
  adapter: ImageRasterAdapter,
  decoded: DecodedRasterImage,
  width: number,
  height: number,
  preferredMime: SupportedReceiptMime,
  quality: number,
): Promise<{
  bytes: Uint8Array;
  mimeType: SupportedReceiptMime;
  webpSupported: boolean;
}> {
  const first = await adapter.encode(decoded, width, height, preferredMime, quality);
  if (preferredMime === 'image/webp' && first.mimeType !== 'image/webp') {
    const fallback = await adapter.encode(decoded, width, height, 'image/jpeg', quality);
    return {
      bytes: fallback.bytes,
      mimeType: 'image/jpeg',
      webpSupported: false,
    };
  }
  return {
    bytes: first.bytes,
    mimeType: preferredMime,
    webpSupported: preferredMime === 'image/webp',
  };
}

export function createImageCompressor(adapter: ImageRasterAdapter): ImageCompressor {
  return {
    async compress(file: Blob): Promise<CompressedImage> {
      validateReceiptInput(file);
      const decoded = await adapter.decode(file);

      try {
        const primarySize = computeTargetDimensions(
          decoded.width,
          decoded.height,
          MAX_RECEIPT_EDGE_PX,
        );

        let preferredMime: SupportedReceiptMime = 'image/webp';
        let best: CompressedImage | null = null;

        for (const quality of QUALITY_STEPS) {
          const encoded = await encodeWithPreferredFormat(
            adapter,
            decoded,
            primarySize.width,
            primarySize.height,
            preferredMime,
            quality,
          );
          if (!encoded.webpSupported) {
            preferredMime = 'image/jpeg';
          }

          best = {
            bytes: encoded.bytes,
            mimeType: encoded.mimeType,
            width: primarySize.width,
            height: primarySize.height,
          };

          if (encoded.bytes.byteLength <= TARGET_OUTPUT_RECEIPT_BYTES) {
            return best;
          }
        }

        if (best && best.bytes.byteLength <= MAX_OUTPUT_RECEIPT_BYTES) {
          return best;
        }

        // Segundo intento con resolución más compacta (1200 px)
        const smallerSize = computeTargetDimensions(
          decoded.width,
          decoded.height,
          FALLBACK_EDGE_PX,
        );
        const compact = await encodeWithPreferredFormat(
          adapter,
          decoded,
          smallerSize.width,
          smallerSize.height,
          preferredMime,
          0.55,
        );

        if (compact.bytes.byteLength <= MAX_OUTPUT_RECEIPT_BYTES) {
          return {
            bytes: compact.bytes,
            mimeType: compact.mimeType,
            width: smallerSize.width,
            height: smallerSize.height,
          };
        }

        throw new Error(
          'No se pudo comprimir el ticket por debajo del límite de 512 KB.',
        );
      } finally {
        decoded.release();
      }
    },
  };
}

async function decodeInBrowser(file: Blob): Promise<DecodedRasterImage> {
  if (typeof globalThis.createImageBitmap === 'function') {
    const bitmap = await globalThis.createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      source: bitmap,
      release() {
        bitmap.close();
      },
    };
  }

  return new Promise<DecodedRasterImage>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        source: img,
        release() {
          URL.revokeObjectURL(url);
        },
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    img.src = url;
  });
}

export async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('No se pudo leer el contenido binario del archivo.'));
      }
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error('Error leyendo el archivo.'));
    reader.readAsArrayBuffer(blob);
  });
}

async function encodeInBrowser(
  decoded: DecodedRasterImage,
  width: number,
  height: number,
  mimeType: SupportedReceiptMime,
  quality: number,
): Promise<EncodedRasterResult> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx || !decoded.source) {
    throw new Error('No se pudo inicializar el lienzo de compresión de imagen.');
  }

  ctx.drawImage(decoded.source, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), mimeType, quality);
  });
  if (!blob) {
    throw new Error('No se pudo comprimir la imagen del ticket.');
  }

  const bytes = await blobToUint8Array(blob);
  return {
    bytes,
    mimeType: blob.type || mimeType,
  };
}

export function createBrowserImageCompressor(): ImageCompressor {
  return createImageCompressor({
    decode: decodeInBrowser,
    encode: encodeInBrowser,
  });
}
