const UUID_PARSE_REGEX =
  /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/i;

export const HUCHAPP_SCHEDULE_NAMESPACE =
  '6b9f2c10-4e3a-5f8d-9b2c-1a7e8f0d3c4b';

function parseUuidBytes(uuid: string): Uint8Array<ArrayBuffer> {
  const normalized = uuid.trim();
  if (!UUID_PARSE_REGEX.test(normalized)) {
    throw new Error(`Namespace UUID inválido: "${uuid}".`);
  }
  const hex = normalized.replace(/-/g, '');
  const bytes = new Uint8Array(new ArrayBuffer(16));
  for (let i = 0; i < 16; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function formatUuidBytes(bytes: Uint8Array): string {
  const hex: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    hex.push(bytes[i].toString(16).padStart(2, '0'));
  }
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}

export async function uuidv5(
  namespaceUuid: string,
  name: string,
): Promise<string> {
  const nsBytes = parseUuidBytes(namespaceUuid);
  const nameBytes = new TextEncoder().encode(name);
  const combined = new Uint8Array(
    new ArrayBuffer(nsBytes.byteLength + nameBytes.byteLength),
  );
  combined.set(nsBytes, 0);
  combined.set(nameBytes, nsBytes.byteLength);

  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-1', combined);
  const hashBytes = new Uint8Array(hashBuffer).slice(0, 16);

  // RFC 4122 / RFC 9562: versión 5 (0101) y variante (10xx)
  hashBytes[6] = (hashBytes[6] & 0x0f) | 0x50;
  hashBytes[8] = (hashBytes[8] & 0x3f) | 0x80;

  return formatUuidBytes(hashBytes);
}

export function computeOccurrenceGuid(
  scheduledRuleId: string,
  occurrenceKey: string,
  accountId: string,
): Promise<string> {
  return uuidv5(
    HUCHAPP_SCHEDULE_NAMESPACE,
    `${scheduledRuleId}|${occurrenceKey}|${accountId}`,
  );
}
