import { describe, expect, it } from 'vitest';
import {
  createMasterKeyCheck,
  deriveMasterKey,
} from '../../infrastructure/crypto/masterKey';
import {
  decryptDeltaDocument,
  decryptSnapshotDocument,
  decodeManifest,
  encodeManifest,
  encryptDeltaDocument,
  encryptSnapshotDocument,
} from './syncCodec';
import type {
  SyncDeltaDocument,
  SyncManifest,
  SyncSnapshotDocument,
} from './syncTypes';

describe('syncCodec', () => {
  async function makeKey(passphrase: string): Promise<{
    key: CryptoKey;
    check: Awaited<ReturnType<typeof createMasterKeyCheck>>;
  }> {
    const check = await createMasterKeyCheck(passphrase, { iterations: 1000 });
    const key = await deriveMasterKey(passphrase, check.salt, check.iterations);
    return { key, check };
  }

  it('cifra y descifra deltas y snapshots con AES-256-GCM v1 + AAD por ruta y oculta datos en claro', async () => {
    const { key } = await makeKey('clave-hogar-codec');
    const { key: wrongKey } = await makeKey('otra-clave-distinta');

    const deltaPath = 'changes/1766832000000_devA_0001.enc';
    const delta: SyncDeltaDocument = {
      version: 1,
      householdId: 'hh-1',
      deviceId: 'devA',
      createdAt: '2026-12-27T12:00:00Z',
      ops: [
        {
          entityType: 'account',
          entityId: 'acc-1',
          baseRevision: 0,
          revision: 1,
          payload: {
            id: 'acc-1',
            householdId: 'hh-1',
            name: 'Ahorro Secreto Ana',
            type: 'savings',
            visibility: 'personal',
            ownerUserId: 'u-1',
            initialBalanceCents: 123_456,
            isArchived: false,
            revision: 1,
            createdAt: '2026-12-27T12:00:00Z',
            updatedAt: '2026-12-27T12:00:00Z',
          },
        },
      ],
    };

    const encryptedDelta = await encryptDeltaDocument(key, deltaPath, delta);
    const asText = new TextDecoder().decode(encryptedDelta);
    expect(asText).not.toContain('Ahorro Secreto Ana');
    expect(asText).not.toContain('123456');

    expect(await decryptDeltaDocument(key, deltaPath, encryptedDelta)).toEqual(delta);

    // Rechaza clave incorrecta, ruta distinta (AAD) y bytes manipulados
    await expect(
      decryptDeltaDocument(wrongKey, deltaPath, encryptedDelta),
    ).rejects.toThrow();
    await expect(
      decryptDeltaDocument(key, 'changes/otra_ruta.enc', encryptedDelta),
    ).rejects.toThrow();

    const tampered = new Uint8Array(encryptedDelta);
    tampered[tampered.length - 1] ^= 0xff;
    await expect(
      decryptDeltaDocument(key, deltaPath, tampered),
    ).rejects.toThrow();

    // Snapshot roundtrip + rechazo de AAD incorrecto
    const snapPath = 'snapshots/1766832000000_devA.enc';
    const snapshot: SyncSnapshotDocument = {
      version: 1,
      householdId: 'hh-1',
      deviceId: 'devA',
      createdAt: '2026-12-27T12:00:00Z',
      appliedDeltas: [deltaPath],
      entities: [
        {
          entityType: 'account',
          entityId: 'acc-1',
          revision: 1,
          payload: delta.ops[0].payload,
        },
      ],
    };

    const encryptedSnap = await encryptSnapshotDocument(key, snapPath, snapshot);
    expect(
      await decryptSnapshotDocument(key, snapPath, encryptedSnap),
    ).toEqual(snapshot);
    await expect(
      decryptSnapshotDocument(key, 'snapshots/otro.enc', encryptedSnap),
    ).rejects.toThrow();
  });

  it('serializa y parsea manifest.json únicamente con metadatos técnicos sin datos financieros', async () => {
    const { check } = await makeKey('clave-hogar-manifest');
    const manifest: SyncManifest = {
      version: 1,
      householdId: 'hh-1',
      kdfSalt: check.salt,
      kdfIterations: check.iterations,
      keyCheckCiphertext: check.ciphertext,
      keyCheckIv: check.iv,
      latestSnapshot: 'snapshots/1766832000000_devA.enc',
      updatedAt: '2026-12-27T12:00:00Z',
    };

    const encoded = encodeManifest(manifest);
    const json = new TextDecoder().decode(encoded);
    expect(json).toContain('kdfSalt');
    expect(json).toContain('latestSnapshot');
    expect(decodeManifest(encoded)).toEqual(manifest);
  });
});
