import { randomInt } from 'crypto';
import prisma from './prisma';

function cleanAlpha(str: string): string {
  return str.toLowerCase().replace(/[^a-z]/g, '');
}

/**
 * Splits firstName / lastName (or falls back to splitting fullName) into clean parts.
 */
export function resolveNameParts(input: {
  firstName?: string;
  lastName?: string;
  name?: string;
}): { firstName: string; lastName: string; fullName: string } {
  const f = (input.firstName || '').trim();
  const l = (input.lastName || '').trim();
  if (f || l) {
    return {
      firstName: f || l,
      lastName: l || f,
      fullName: [f, l].filter(Boolean).join(' ').trim(),
    };
  }
  const full = (input.name || '').trim();
  const parts = full.split(/\s+/).filter(Boolean);
  const first = parts[0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1] : first;
  return { firstName: first, lastName: last, fullName: full };
}

/**
 * Builds a clean lowercase `firstname.lastname` username base.
 */
export function buildBaseUsername(firstName: string, lastName: string): string {
  const f = cleanAlpha(firstName);
  const l = cleanAlpha(lastName);
  if (f && l && f !== l) return `${f}.${l}`;
  return f || l || `user${randomInt(100, 999)}`;
}

/**
 * Guarantees a unique username & internal email (`<username>@ndc.gh`) in the database.
 */
export async function generateUniqueUsernameAndEmail(
  firstName: string,
  lastName: string,
  preferredUsername?: string
): Promise<{ username: string; email: string }> {
  const base =
    preferredUsername && preferredUsername.trim()
      ? preferredUsername.trim().toLowerCase().replace(/\s+/g, '.')
      : buildBaseUsername(firstName, lastName);

  let candidate = base;
  let suffix = 2;

  while (true) {
    const email = `${candidate}@ndc.gh`;
    const exists = await prisma.user.findFirst({
      where: {
        OR: [
          { customId: { equals: candidate, mode: 'insensitive' } },
          { email: { equals: email, mode: 'insensitive' } },
        ],
      },
      select: { id: true },
    });
    if (!exists) {
      return { username: candidate, email };
    }
    candidate = `${base}${suffix}`;
    suffix++;
  }
}

/**
 * Generates a simple, non-guessable password:
 * first 3–4 letters of surname + 3 random digits (2–9, avoiding 0/1 ambiguity).
 */
export function generateSurnamePassword(lastName: string, fallbackName = ''): string {
  const raw = cleanAlpha(lastName) || cleanAlpha(fallbackName) || 'ndc';
  const prefix = raw.slice(0, 4);
  const digits = Array.from({ length: 3 }, () => String(randomInt(2, 10))).join('');
  return `${prefix}${digits}`;
}
