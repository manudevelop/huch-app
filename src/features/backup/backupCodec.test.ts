import { describe, expect, it } from 'vitest';
import {
  createMasterKeyCheck,
  deriveMasterKey,
} from '../../infrastructure/crypto/masterKey';
import type { SyncSnapshotDocument } from '../sync/syncTypes';
import {
  BACKUP_FORMAT_ID,
  BACKUP_FORMAT_VERSION,
  decodeBackupReceiptBlobs,
  decryptLocalBackupSnapshot,
  encodeLocalBackup,
  parseLocalBackupEnvelope,
} from './backupCodec';

describe('backupCodec (.huchbackup cifrado E2E)', () => {
  it('codifica y descodifica el snapshot y los blobs de tickets sin exponer datos financieros ni nombre del hogar en claro', async () => {
    const keyCheck = await createMasterKeyCheck('clave-backup-2027', {
      iterations: 1000,
    });
    const masterKey = await deriveMasterKey(
      'clave-backup-2027',
      keyCheck.salt,
      keyCheck.iterations,
    );

    const householdId = 'hh-secret-1';
    const snapshot: SyncSnapshotDocument = {
      version: 1,
      householdId,
      deviceId: 'dev-1',
      createdAt: '2027-01-01T10:00:00.000Z',
      appliedDeltas: ['changes/001.enc'],
      entities: [
        {
          entityType: 'household',
          entityId: householdId,
          revision: 1,
          payload: {
            id: householdId,
            name: 'Casa Secreta Familia Ruiz',
            currency: 'EUR',
            kdfSalt: keyCheck.salt,
            kdfIterations: keyCheck.iterations,
            keyCheckCiphertext: keyCheck.ciphertext,
            keyCheckIv: keyCheck.iv,
            revision: 1,
            createdAt: '2027-01-01T09:00:00.000Z',
            updatedAt: '2027-01-01T09:00:00.000Z',
          },
        },
      ],
    };

    const receiptBlob = new Uint8Array([11, 22, 33, 44, 55]);
    const encodedBytes = await encodeLocalBackup({
      masterKey,
      exportedAt: '2027-01-01T10:00:00.000Z',
      household: {
        id: householdId,
        kdfSalt: keyCheck.salt,
        kdfIterations: keyCheck.iterations,
        keyCheckCiphertext: keyCheck.ciphertext,
        keyCheckIv: keyCheck.iv,
      },
      snapshot,
      encryptedReceipts: new Map([['rcpt-1', receiptBlob]]),
    });

    const rawText = new TextDecoder().decode(encodedBytes);
    // La cabecera/JSON nunca expone el nombre del hogar ni datos financieros en claro
    expect(rawText).not.toContain('Casa Secreta Familia Ruiz');
    expect(rawText).not.toContain('EUR');

    const envelope = parseLocalBackupEnvelope(encodedBytes);
    expect(envelope.format).toBe(BACKUP_FORMAT_ID);
    expect(envelope.version).toBe(BACKUP_FORMAT_VERSION);
    expect(envelope.householdId).toBe(householdId);

    const decryptedSnapshot = await decryptLocalBackupSnapshot(masterKey, envelope);
    expect(decryptedSnapshot).toEqual(snapshot);

    const blobs = decodeBackupReceiptBlobs(envelope);
    expect(Array.from(blobs.get('rcpt-1') ?? [])).toEqual([11, 22, 33, 44, 55]);
  });

  it('rechaza ficheros con JSON inválido, formato incorrecto o ciphertext manipulado', async () => {
    expect(() =>
      parseLocalBackupEnvelope(new TextEncoder().encode('esto no es json')),
    ).toThrow(/formato|válid|copia/i);

    expect(() =>
      parseLocalBackupEnvelope(
        new TextEncoder().encode(JSON.stringify({ format: 'otro', version: 1 })),
      ),
    ).toThrow(/formato|válid|copia/i);

    const keyCheck = await createMasterKeyCheck('clave-tamper-2027', {
      iterations: 1000,
    });
    const masterKey = await deriveMasterKey(
      'clave-tamper-2027',
      keyCheck.salt,
      keyCheck.iterations,
    );
    const otherKey = await deriveMasterKey(
      'otra-clave-distinta',
      keyCheck.salt,
      keyCheck.iterations,
    );

    const encodedBytes = await encodeLocalBackup({
      masterKey,
      exportedAt: '2027-01-01T10:00:00.000Z',
      household: {
        id: 'hh-tamper',
        kdfSalt: keyCheck.salt,
        kdfIterations: keyCheck.iterations,
        keyCheckCiphertext: keyCheck.ciphertext,
        keyCheckIv: keyCheck.iv,
      },
      snapshot: {
        version: 1,
        householdId: 'hh-tamper',
        deviceId: 'dev-1',
        createdAt: '2027-01-01T10:00:00.000Z',
        appliedDeltas: [],
        entities: [],
      },
      encryptedReceipts: new Map(),
    });

    const envelope = parseLocalBackupEnvelope(encodedBytes);
    await expect(decryptLocalBackupSnapshot(otherKey, envelope)).rejects.toThrow();

    // Manipular householdId en la cabecera rompe AAD de AES-GCM
    const tamperedEnvelope = { ...envelope, householdId: 'hh-otro' };
    await expect(
      decryptLocalBackupSnapshot(masterKey, tamperedEnvelope),
    ).rejects.toThrow();
  });
});
