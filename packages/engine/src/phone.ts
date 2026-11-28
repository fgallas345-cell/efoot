import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';

/** Normalise un numéro au format international E.164 (ex. +2250701020304). Retourne null si invalide. */
export function normalizePhone(input: string, defaultCountry: CountryCode = 'CI'): string | null {
  const raw = input.trim().replace(/[\s.\-()]/g, '');
  if (!raw) return null;
  const withPlus = raw.startsWith('00') ? `+${raw.slice(2)}` : raw;
  const p = parsePhoneNumberFromString(withPlus, defaultCountry);
  if (!p || !p.isPossible()) return null;
  return p.number;
}

export function formatPhone(e164: string): string {
  const p = parsePhoneNumberFromString(e164);
  return p ? p.formatInternational() : e164;
}

export interface ParsedLine {
  name: string;
  phone: string | null;
  raw: string;
  error?: string;
}

/**
 * Analyse une liste collée « nom ; numéro » (séparateurs acceptés : ; , tabulation).
 * Le numéro est facultatif.
 */
export function parseParticipantList(text: string, defaultCountry: CountryCode = 'CI'): ParsedLine[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((raw) => {
      const parts = raw.split(/[;,\t]/).map((s) => s.trim());
      let name = parts[0] ?? '';
      let phoneRaw = parts[1] ?? '';
      // « Nom +225 07 ... » sans séparateur
      if (parts.length === 1) {
        const m = raw.match(/^(.*?)(\+?\d[\d\s.\-()]{6,})$/);
        if (m) {
          name = m[1].trim();
          phoneRaw = m[2];
        }
      }
      if (!name) return { name: '', phone: null, raw, error: 'Nom manquant' };
      if (!phoneRaw) return { name, phone: null, raw };
      const phone = normalizePhone(phoneRaw, defaultCountry);
      return phone ? { name, phone, raw } : { name, phone: null, raw, error: 'Numéro invalide' };
    });
}

export const COUNTRIES: { code: CountryCode; name: string; dial: string }[] = [
  { code: 'CI', name: 'Côte d’Ivoire', dial: '+225' },
  { code: 'SN', name: 'Sénégal', dial: '+221' },
  { code: 'ML', name: 'Mali', dial: '+223' },
  { code: 'BF', name: 'Burkina Faso', dial: '+226' },
  { code: 'GN', name: 'Guinée', dial: '+224' },
  { code: 'CM', name: 'Cameroun', dial: '+237' },
  { code: 'BJ', name: 'Bénin', dial: '+229' },
  { code: 'TG', name: 'Togo', dial: '+228' },
  { code: 'NE', name: 'Niger', dial: '+227' },
  { code: 'GA', name: 'Gabon', dial: '+241' },
  { code: 'CG', name: 'Congo', dial: '+242' },
  { code: 'CD', name: 'RD Congo', dial: '+243' },
  { code: 'MA', name: 'Maroc', dial: '+212' },
  { code: 'DZ', name: 'Algérie', dial: '+213' },
  { code: 'TN', name: 'Tunisie', dial: '+216' },
  { code: 'FR', name: 'France', dial: '+33' },
  { code: 'BE', name: 'Belgique', dial: '+32' },
  { code: 'CH', name: 'Suisse', dial: '+41' },
  { code: 'CA', name: 'Canada', dial: '+1' },
  { code: 'US', name: 'États-Unis', dial: '+1' },
  { code: 'GB', name: 'Royaume-Uni', dial: '+44' },
];
