import {
  createMasterKeyCheck,
  verifyMasterKey,
} from '../../infrastructure/crypto/masterKey';
import { hashPin, isValidPinFormat } from '../../infrastructure/crypto/pinHash';
import type { SqlExecutor } from '../../infrastructure/db/types';
import {
  insertMemberRecord,
  toPublicMember,
  type Member,
} from '../auth/memberRepository';
import {
  findHouseholdRecord,
  insertHouseholdRecord,
  toPublicHousehold,
  updateHouseholdNameRecord,
  type Household,
} from './householdRepository';

export const SUPPORTED_CURRENCIES = ['EUR', 'USD', 'GBP', 'MXN', 'COP', 'ARS'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export interface SetupHouseholdInput {
  householdName: string;
  currency: string;
  masterPassphrase: string;
  masterPassphraseConfirm: string;
  firstMemberName: string;
  firstMemberPin: string;
}

export interface SetupHouseholdResult {
  household: Household;
  firstMember: Member;
}

export interface HouseholdCryptoConfig {
  masterKeyIterations?: number;
  pinIterations?: number;
}

export interface HouseholdService {
  getHousehold(): Promise<Household | null>;
  setupHousehold(input: SetupHouseholdInput): Promise<SetupHouseholdResult>;
  verifyPassphrase(passphrase: string): Promise<boolean>;
  updateHouseholdName(newName: string): Promise<Household>;
}

const MIN_MASTER_KEY_LENGTH = 8;

export function createHouseholdService(
  db: SqlExecutor,
  cryptoConfig: HouseholdCryptoConfig = {},
): HouseholdService {
  return {
    async getHousehold(): Promise<Household | null> {
      const record = await findHouseholdRecord(db);
      return record ? toPublicHousehold(record) : null;
    },

    async setupHousehold(input: SetupHouseholdInput): Promise<SetupHouseholdResult> {
      const householdName = input.householdName.trim();
      const firstMemberName = input.firstMemberName.trim();
      const currency = (input.currency || 'EUR').trim().toUpperCase();

      if (!householdName) {
        throw new Error('El nombre del hogar es obligatorio.');
      }
      if (!currency || currency.length !== 3) {
        throw new Error('Selecciona una moneda válida (código ISO de 3 letras).');
      }
      if (input.masterPassphrase.length < MIN_MASTER_KEY_LENGTH) {
        throw new Error(
          `La clave maestra debe tener al menos ${MIN_MASTER_KEY_LENGTH} caracteres.`,
        );
      }
      if (input.masterPassphrase !== input.masterPassphraseConfirm) {
        throw new Error('Las claves maestras no coinciden.');
      }
      if (!firstMemberName) {
        throw new Error('El nombre del primer miembro es obligatorio.');
      }
      if (!isValidPinFormat(input.firstMemberPin)) {
        throw new Error('El PIN debe tener entre 4 y 6 dígitos numéricos.');
      }

      const existing = await findHouseholdRecord(db);
      if (existing) {
        throw new Error('El hogar ya está configurado en este dispositivo.');
      }

      const [keyCheck, pinRecord] = await Promise.all([
        createMasterKeyCheck(input.masterPassphrase, {
          iterations: cryptoConfig.masterKeyIterations,
        }),
        hashPin(input.firstMemberPin, {
          iterations: cryptoConfig.pinIterations,
        }),
      ]);

      const now = new Date().toISOString();
      const householdRecord = {
        id: globalThis.crypto.randomUUID(),
        name: householdName,
        currency,
        kdfSalt: keyCheck.salt,
        kdfIterations: keyCheck.iterations,
        keyCheckCiphertext: keyCheck.ciphertext,
        keyCheckIv: keyCheck.iv,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };

      const memberRecord = {
        id: globalThis.crypto.randomUUID(),
        householdId: householdRecord.id,
        name: firstMemberName,
        pinHash: pinRecord.hash,
        pinSalt: pinRecord.salt,
        pinIterations: pinRecord.iterations,
        isActive: true,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };

      await db.transaction(async (tx) => {
        await insertHouseholdRecord(tx, householdRecord);
        await insertMemberRecord(tx, memberRecord);
      });

      return {
        household: toPublicHousehold(householdRecord),
        firstMember: toPublicMember(memberRecord),
      };
    },

    async verifyPassphrase(passphrase: string): Promise<boolean> {
      const record = await findHouseholdRecord(db);
      if (!record) {
        return false;
      }
      return verifyMasterKey(passphrase, {
        salt: record.kdfSalt,
        iterations: record.kdfIterations,
        ciphertext: record.keyCheckCiphertext,
        iv: record.keyCheckIv,
      });
    },

    async updateHouseholdName(newName: string): Promise<Household> {
      const trimmed = newName.trim();
      if (!trimmed) {
        throw new Error('El nombre del hogar es obligatorio.');
      }
      const existing = await findHouseholdRecord(db);
      if (!existing) {
        throw new Error('No hay ningún hogar configurado.');
      }

      const now = new Date().toISOString();
      await updateHouseholdNameRecord(db, existing.id, trimmed, now);

      const updated = await findHouseholdRecord(db);
      if (!updated) {
        throw new Error('No se pudo recuperar el hogar actualizado.');
      }
      return toPublicHousehold(updated);
    },
  };
}
