import { COUNTRIES } from '@efoot/engine';
import { Input, Select } from './ui';

const COUNTRY_KEY = 'efoot.country';

export function getDefaultCountry(): string {
  try {
    const saved = localStorage.getItem(COUNTRY_KEY);
    if (saved) return saved;
  } catch {
    /* ignore */
  }
  const region = (navigator.language || '').split('-')[1]?.toUpperCase();
  return COUNTRIES.some((c) => c.code === region) ? region! : 'CI';
}

export function saveCountry(c: string) {
  try {
    localStorage.setItem(COUNTRY_KEY, c);
  } catch {
    /* ignore */
  }
}

const flag = (code: string) => String.fromCodePoint(...code.split('').map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

export function CountrySelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  return (
    <div className="w-[7.25rem] shrink-0">
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Pays" className="font-semibold">
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {flag(c.code)} {c.dial}
          </option>
        ))}
      </Select>
    </div>
  );
}

export function PhoneInput({
  country,
  onCountry,
  value,
  onChange,
  id,
  autoFocus,
}: {
  country: string;
  onCountry: (v: string) => void;
  value: string;
  onChange: (v: string) => void;
  id?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="flex gap-2">
      <CountrySelect value={country} onChange={onCountry} />
      <Input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="07 01 02 03 04"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        className="font-semibold tracking-wide"
      />
    </div>
  );
}
