import { describe, expect, it } from 'vitest';
import { formatCents, formatCentsForInput, parseAmountToCents } from './money';

describe('money utilities', () => {
  it('convierte importes válidos a céntimos enteros exactos', () => {
    expect(parseAmountToCents('0')).toBe(0);
    expect(parseAmountToCents('1500')).toBe(150_000);
    expect(parseAmountToCents('1500.5')).toBe(150_050);
    expect(parseAmountToCents('1500.50')).toBe(150_050);
    expect(parseAmountToCents('1500,50')).toBe(150_050);
    expect(parseAmountToCents('  19,99  ')).toBe(1999);
    expect(parseAmountToCents('-42.75')).toBe(-4275);
    expect(parseAmountToCents('-0,05')).toBe(-5);
  });

  it('rechaza formatos numéricos inválidos o con más de 2 decimales', () => {
    expect(() => parseAmountToCents('')).toThrow(/importe válido/i);
    expect(() => parseAmountToCents('abc')).toThrow(/importe válido/i);
    expect(() => parseAmountToCents('12.345')).toThrow(/importe válido/i);
    expect(() => parseAmountToCents('1.2.3')).toThrow(/importe válido/i);
    expect(() => parseAmountToCents('--5')).toThrow(/importe válido/i);
  });

  it('formatea céntimos con la moneda del hogar y para campos de edición', () => {
    const formattedEur = formatCents(150_050, 'EUR');
    expect(formattedEur).toMatch(/1500,50|1\.500,50/);
    expect(formattedEur).toContain('€');

    expect(formatCentsForInput(150_050)).toBe('1500.50');
    expect(formatCentsForInput(-4275)).toBe('-42.75');
    expect(formatCentsForInput(0)).toBe('0.00');
  });
});
