import {
  hashPin,
  isValidPinFormat,
  verifyPin,
} from '../../infrastructure/crypto/pinHash';
import type { SqlExecutor } from '../../infrastructure/db/types';
import {
  countActiveMembers,
  deactivateMemberRecord,
  findMemberById,
  insertMemberRecord,
  listActiveMemberRecords,
  toPublicMember,
  updateMemberNameRecord,
  updateMemberPinRecord,
  type Member,
} from './memberRepository';

export interface AddMemberInput {
  householdId: string;
  name: string;
  pin: string;
}

export interface MemberCryptoConfig {
  pinIterations?: number;
}

export interface MemberService {
  listActiveMembers(): Promise<Member[]>;
  authenticateWithPin(memberId: string, pin: string): Promise<Member | null>;
  addMember(input: AddMemberInput): Promise<Member>;
  renameMember(memberId: string, newName: string): Promise<Member>;
  changeOwnPin(memberId: string, currentPin: string, newPin: string): Promise<void>;
  resetMemberPin(memberId: string, newPin: string): Promise<void>;
  deactivateMember(memberId: string): Promise<void>;
}

export function createMemberService(
  db: SqlExecutor,
  cryptoConfig: MemberCryptoConfig = {},
): MemberService {
  return {
    async listActiveMembers(): Promise<Member[]> {
      const records = await listActiveMemberRecords(db);
      return records.map(toPublicMember);
    },

    async authenticateWithPin(memberId: string, pin: string): Promise<Member | null> {
      const record = await findMemberById(db, memberId);
      if (!record || !record.isActive) {
        return null;
      }

      const valid = await verifyPin(pin, {
        hash: record.pinHash,
        salt: record.pinSalt,
        iterations: record.pinIterations,
      });

      return valid ? toPublicMember(record) : null;
    },

    async addMember(input: AddMemberInput): Promise<Member> {
      const trimmedName = input.name.trim();
      if (!trimmedName) {
        throw new Error('El nombre del miembro es obligatorio.');
      }
      if (!isValidPinFormat(input.pin)) {
        throw new Error('El PIN debe tener entre 4 y 6 dígitos numéricos.');
      }

      const pinRecord = await hashPin(input.pin, {
        iterations: cryptoConfig.pinIterations,
      });
      const now = new Date().toISOString();
      const record = {
        id: globalThis.crypto.randomUUID(),
        householdId: input.householdId,
        name: trimmedName,
        pinHash: pinRecord.hash,
        pinSalt: pinRecord.salt,
        pinIterations: pinRecord.iterations,
        isActive: true,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };

      await insertMemberRecord(db, record);
      return toPublicMember(record);
    },

    async renameMember(memberId: string, newName: string): Promise<Member> {
      const trimmedName = newName.trim();
      if (!trimmedName) {
        throw new Error('El nombre del miembro es obligatorio.');
      }
      const existing = await findMemberById(db, memberId);
      if (!existing || !existing.isActive) {
        throw new Error('El miembro no existe o está inactivo.');
      }

      await updateMemberNameRecord(db, memberId, trimmedName, new Date().toISOString());
      const updated = await findMemberById(db, memberId);
      if (!updated) {
        throw new Error('No se pudo recuperar el miembro actualizado.');
      }
      return toPublicMember(updated);
    },

    async changeOwnPin(
      memberId: string,
      currentPin: string,
      newPin: string,
    ): Promise<void> {
      if (!isValidPinFormat(newPin)) {
        throw new Error('El nuevo PIN debe tener entre 4 y 6 dígitos numéricos.');
      }
      const existing = await findMemberById(db, memberId);
      if (!existing || !existing.isActive) {
        throw new Error('El miembro no existe o está inactivo.');
      }

      const validCurrent = await verifyPin(currentPin, {
        hash: existing.pinHash,
        salt: existing.pinSalt,
        iterations: existing.pinIterations,
      });
      if (!validCurrent) {
        throw new Error('El PIN actual no es correcto.');
      }

      const nextPin = await hashPin(newPin, {
        iterations: cryptoConfig.pinIterations,
      });
      await updateMemberPinRecord(
        db,
        memberId,
        nextPin.hash,
        nextPin.salt,
        nextPin.iterations,
        new Date().toISOString(),
      );
    },

    async resetMemberPin(memberId: string, newPin: string): Promise<void> {
      if (!isValidPinFormat(newPin)) {
        throw new Error('El nuevo PIN debe tener entre 4 y 6 dígitos numéricos.');
      }
      const existing = await findMemberById(db, memberId);
      if (!existing || !existing.isActive) {
        throw new Error('El miembro no existe o está inactivo.');
      }

      const nextPin = await hashPin(newPin, {
        iterations: cryptoConfig.pinIterations,
      });
      await updateMemberPinRecord(
        db,
        memberId,
        nextPin.hash,
        nextPin.salt,
        nextPin.iterations,
        new Date().toISOString(),
      );
    },

    async deactivateMember(memberId: string): Promise<void> {
      const existing = await findMemberById(db, memberId);
      if (!existing || !existing.isActive) {
        throw new Error('El miembro no existe o ya está inactivo.');
      }

      const activeCount = await countActiveMembers(db);
      if (activeCount <= 1) {
        throw new Error('Debe existir al menos un miembro activo en el hogar.');
      }

      await deactivateMemberRecord(db, memberId, new Date().toISOString());
    },
  };
}
