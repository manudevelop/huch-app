import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PIN_ITERATIONS,
  hashPin,
  isValidPinFormat,
  verifyPin,
} from './pinHash';

const TEST_ITERATIONS = 1000;

describe('pinHash', () => {
  it('usa 100000 iteraciones PBKDF2 por defecto en producción', () => {
    expect(DEFAULT_PIN_ITERATIONS).toBe(100_000);
  });

  it('valida únicamente PINs de 4 a 6 dígitos numéricos', () => {
    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('01234')).toBe(true);
    expect(isValidPinFormat('987654')).toBe(true);

    expect(isValidPinFormat('')).toBe(false);
    expect(isValidPinFormat('123')).toBe(false);
    expect(isValidPinFormat('1234567')).toBe(false);
    expect(isValidPinFormat('12a4')).toBe(false);
    expect(isValidPinFormat('12 34')).toBe(false);
  });

  it('rechaza hashear PINs con formato inválido', async () => {
    await expect(hashPin('12', { iterations: TEST_ITERATIONS })).rejects.toThrow(/4 y 6/);
    await expect(hashPin('abcd', { iterations: TEST_ITERATIONS })).rejects.toThrow(/4 y 6/);
  });

  it('genera una sal aleatoria única por usuario y nunca almacena el PIN en claro', async () => {
    const first = await hashPin('1234', { iterations: TEST_ITERATIONS });
    const second = await hashPin('1234', { iterations: TEST_ITERATIONS });

    expect(first.salt).toBeTruthy();
    expect(first.hash).toBeTruthy();
    expect(first.iterations).toBe(TEST_ITERATIONS);
    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
    expect(first.hash).not.toContain('1234');
  });

  it('verifica correctamente el PIN original y rechaza PINs incorrectos', async () => {
    const stored = await hashPin('0482', { iterations: TEST_ITERATIONS });

    await expect(verifyPin('0482', stored)).resolves.toBe(true);
    await expect(verifyPin('0483', stored)).resolves.toBe(false);
    await expect(verifyPin('482', stored)).resolves.toBe(false);
  });
});
