const AMOUNT_REGEX = /^(-?)(\d+)(?:[.,](\d{1,2}))?$/;

export function parseAmountToCents(raw: string): number {
  const normalized = raw.trim();
  const match = AMOUNT_REGEX.exec(normalized);
  if (!match) {
    throw new Error('Introduce un importe válido con hasta 2 decimales.');
  }

  const sign = match[1] === '-' ? -1 : 1;
  const whole = Number.parseInt(match[2], 10);
  const fracRaw = match[3] ?? '';
  const frac = fracRaw.length === 0
    ? 0
    : fracRaw.length === 1
      ? Number.parseInt(fracRaw, 10) * 10
      : Number.parseInt(fracRaw, 10);

  const cents = sign * (whole * 100 + frac);
  if (!Number.isSafeInteger(cents)) {
    throw new Error('El importe excede el rango numérico admitido.');
  }
  return Object.is(cents, -0) ? 0 : cents;
}

export function formatCents(cents: number, currency: string): string {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency,
  }).format(cents / 100);
}

export function formatCentsForInput(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}
