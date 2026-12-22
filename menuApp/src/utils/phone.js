// src/utils/phone.js

export const COUNTRY_CODES = [
  { code: 'IN', name: 'India', dialCode: '+91', flag: '🇮🇳', minDigits: 10, maxDigits: 10 },
  { code: 'AE', name: 'United Arab Emirates', dialCode: '+971', flag: '🇦🇪', minDigits: 8, maxDigits: 9 },
  { code: 'SA', name: 'Saudi Arabia', dialCode: '+966', flag: '🇸🇦', minDigits: 8, maxDigits: 9 },
  { code: 'QA', name: 'Qatar', dialCode: '+974', flag: '🇶🇦', minDigits: 8, maxDigits: 8 },
  { code: 'KW', name: 'Kuwait', dialCode: '+965', flag: '🇰🇼', minDigits: 8, maxDigits: 8 },
  { code: 'OM', name: 'Oman', dialCode: '+968', flag: '🇴🇲', minDigits: 8, maxDigits: 8 },
  { code: 'BH', name: 'Bahrain', dialCode: '+973', flag: '🇧🇭', minDigits: 8, maxDigits: 8 },
  { code: 'GB', name: 'United Kingdom', dialCode: '+44', flag: '🇬🇧', minDigits: 10, maxDigits: 11 },
  { code: 'US', name: 'United States / Canada', dialCode: '+1', flag: '🇺🇸', minDigits: 10, maxDigits: 10 },
  { code: 'AU', name: 'Australia', dialCode: '+61', flag: '🇦🇺', minDigits: 9, maxDigits: 9 },
  { code: 'NZ', name: 'New Zealand', dialCode: '+64', flag: '🇳🇿', minDigits: 8, maxDigits: 10 },
  { code: 'SG', name: 'Singapore', dialCode: '+65', flag: '🇸🇬', minDigits: 8, maxDigits: 8 },
  { code: 'MY', name: 'Malaysia', dialCode: '+60', flag: '🇲🇾', minDigits: 9, maxDigits: 10 },
  { code: 'DE', name: 'Germany', dialCode: '+49', flag: '🇩🇪', minDigits: 7, maxDigits: 12 },
  { code: 'FR', name: 'France', dialCode: '+33', flag: '🇫🇷', minDigits: 9, maxDigits: 9 },
  { code: 'IT', name: 'Italy', dialCode: '+39', flag: '🇮🇹', minDigits: 9, maxDigits: 10 },
  { code: 'NL', name: 'Netherlands', dialCode: '+31', flag: '🇳🇱', minDigits: 9, maxDigits: 9 },
  { code: 'IE', name: 'Ireland', dialCode: '+353', flag: '🇮🇪', minDigits: 9, maxDigits: 9 },
  { code: 'CH', name: 'Switzerland', dialCode: '+41', flag: '🇨🇭', minDigits: 9, maxDigits: 9 },
  { code: 'LK', name: 'Sri Lanka', dialCode: '+94', flag: '🇱🇰', minDigits: 9, maxDigits: 9 },
  { code: 'NP', name: 'Nepal', dialCode: '+977', flag: '🇳🇵', minDigits: 10, maxDigits: 10 },
  { code: 'BD', name: 'Bangladesh', dialCode: '+880', flag: '🇧🇩', minDigits: 10, maxDigits: 10 },
  { code: 'MV', name: 'Maldives', dialCode: '+960', flag: '🇲🇻', minDigits: 7, maxDigits: 7 },
  { code: 'PH', name: 'Philippines', dialCode: '+63', flag: '🇵🇭', minDigits: 10, maxDigits: 10 },
  { code: 'JP', name: 'Japan', dialCode: '+81', flag: '🇯🇵', minDigits: 9, maxDigits: 11 },
  { code: 'KR', name: 'South Korea', dialCode: '+82', flag: '🇰🇷', minDigits: 9, maxDigits: 11 },
  { code: 'ZA', name: 'South Africa', dialCode: '+27', flag: '🇿🇦', minDigits: 9, maxDigits: 9 },
];

export const DEFAULT_COUNTRY = COUNTRY_CODES[0];

const COUNTRIES_BY_DIAL_LENGTH = [...COUNTRY_CODES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length
);

export const sanitizePhoneDigits = (value, country = DEFAULT_COUNTRY) => {
  if (!value) return '';
  let digits = String(value).replace(/\D/g, '');
  if (country.dialCode === '+91') {
    if (digits.length === 12 && digits.startsWith('91')) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
  }
  const max = country.maxDigits || 15;
  return digits.slice(0, max);
};

export const isValidPhoneForCountry = (digits, country = DEFAULT_COUNTRY) => {
  if (!digits) return false;
  if (country.dialCode === '+91') {
    return /^[6-9]\d{9}$/.test(digits);
  }
  const min = country.minDigits || 6;
  const max = country.maxDigits || 15;
  return /^\d+$/.test(digits) && digits.length >= min && digits.length <= max;
};

export const formatInternationalPhone = (country, digits) => {
  const cleaned = sanitizePhoneDigits(digits, country);
  if (!cleaned) return '';
  return `${country.dialCode} ${cleaned}`;
};

export const parsePhoneNumber = (value) => {
  if (!value) {
    return { country: DEFAULT_COUNTRY, digits: '' };
  }
  const trimmed = String(value).trim();
  if (!trimmed) {
    return { country: DEFAULT_COUNTRY, digits: '' };
  }

  if (trimmed.startsWith('+')) {
    const matched = COUNTRIES_BY_DIAL_LENGTH.find((entry) =>
      trimmed.startsWith(entry.dialCode)
    );
    if (matched) {
      const rest = trimmed.slice(matched.dialCode.length);
      return {
        country: matched,
        digits: sanitizePhoneDigits(rest, matched),
      };
    }
    const fallbackMatch = trimmed.match(/^(\+\d{1,4})\s*(.*)$/);
    if (fallbackMatch) {
      const dialCode = fallbackMatch[1];
      const fallbackCountry = {
        code: dialCode,
        name: dialCode,
        dialCode,
        flag: '🌐',
        minDigits: 6,
        maxDigits: 15,
      };
      return {
        country: fallbackCountry,
        digits: sanitizePhoneDigits(fallbackMatch[2], fallbackCountry),
      };
    }
  }

  return {
    country: DEFAULT_COUNTRY,
    digits: sanitizePhoneDigits(trimmed, DEFAULT_COUNTRY),
  };
};

export const getPhoneValidationError = (country, label = 'phone number') => {
  if (country.dialCode === '+91') {
    return label === 'phone number'
      ? 'Please enter a valid 10-digit Indian mobile number.'
      : `Please enter a valid 10-digit Indian ${label}.`;
  }
  const range =
    country.minDigits === country.maxDigits
      ? `${country.minDigits} digits`
      : `${country.minDigits}-${country.maxDigits} digits`;
  return `Please enter a valid ${label} (${range}) for ${country.name}.`;
};
