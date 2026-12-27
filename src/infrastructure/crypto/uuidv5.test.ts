import { describe, expect, it } from 'vitest';
import {
  HUCHAPP_SCHEDULE_NAMESPACE,
  computeOccurrenceGuid,
  uuidv5,
} from './uuidv5';

const NAMESPACE_DNS = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const UUID_V5_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidv5 y computeOccurrenceGuid', () => {
  it('cumple los vectores oficiales RFC 4122 / RFC 9562 para UUIDv5', async () => {
    await expect(uuidv5(NAMESPACE_DNS, 'python.org')).resolves.toBe(
      '886313e1-3b8a-5372-9b90-0c9aee199e5d',
    );
    await expect(uuidv5(NAMESPACE_DNS, 'www.example.com')).resolves.toBe(
      '2ed6657d-e927-568b-95e1-2665a8aea6a2',
    );
  });

  it('rechaza un namespace UUID mal formado', async () => {
    await expect(uuidv5('no-es-un-uuid', 'abc')).rejects.toThrow(/namespace/i);
  });

  it('genera un GUID determinista RFC 4122 v5 para cada ocurrencia y cambia al variar regla, fecha o cuenta', async () => {
    expect(HUCHAPP_SCHEDULE_NAMESPACE).toMatch(UUID_V5_REGEX);

    const id1 = await computeOccurrenceGuid('rule-1', '2027-02-01', 'acc-1');
    const id2 = await computeOccurrenceGuid('rule-1', '2027-02-01', 'acc-1');
    const diffRule = await computeOccurrenceGuid('rule-2', '2027-02-01', 'acc-1');
    const diffDate = await computeOccurrenceGuid('rule-1', '2027-03-01', 'acc-1');
    const diffAcc = await computeOccurrenceGuid('rule-1', '2027-02-01', 'acc-2');

    expect(id1).toMatch(UUID_V5_REGEX);
    expect(id1).toBe(id2);
    expect(id1).not.toBe(diffRule);
    expect(id1).not.toBe(diffDate);
    expect(id1).not.toBe(diffAcc);
  });
});
