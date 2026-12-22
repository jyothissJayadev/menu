import assert from 'node:assert/strict';
import test from 'node:test';

import {
  COUNTRY_CODES,
  DEFAULT_COUNTRY,
  formatInternationalPhone,
  getPhoneValidationError,
  isValidPhoneForCountry,
  parsePhoneNumber,
  sanitizePhoneDigits,
} from '../src/utils/phone.js';

const findCountry = (code) => COUNTRY_CODES.find((c) => c.code === code);

test('defaults to India (+91)', () => {
  assert.equal(DEFAULT_COUNTRY.code, 'IN');
  assert.equal(DEFAULT_COUNTRY.dialCode, '+91');
  const parsed = parsePhoneNumber('');
  assert.equal(parsed.country.dialCode, '+91');
  assert.equal(parsed.digits, '');
});

test('parses Indian and international numbers accurately', () => {
  assert.deepEqual(parsePhoneNumber('+91 9876543210'), {
    country: DEFAULT_COUNTRY,
    digits: '9876543210',
  });
  assert.deepEqual(parsePhoneNumber('919876543210'), {
    country: DEFAULT_COUNTRY,
    digits: '9876543210',
  });
  assert.deepEqual(parsePhoneNumber('09876543210'), {
    country: DEFAULT_COUNTRY,
    digits: '9876543210',
  });
  assert.deepEqual(parsePhoneNumber('+971 501234567'), {
    country: findCountry('AE'),
    digits: '501234567',
  });
  assert.deepEqual(parsePhoneNumber('+65 91234567'), {
    country: findCountry('SG'),
    digits: '91234567',
  });
  const unknown = parsePhoneNumber('+55 11987654321');
  assert.equal(unknown.country.dialCode, '+55');
  assert.equal(unknown.digits, '11987654321');
});

test('validates and formats numbers per country', () => {
  assert.equal(isValidPhoneForCountry('9876543210', DEFAULT_COUNTRY), true);
  assert.equal(isValidPhoneForCountry('5876543210', DEFAULT_COUNTRY), false);
  assert.equal(isValidPhoneForCountry('98765', DEFAULT_COUNTRY), false);

  const uae = findCountry('AE');
  assert.equal(isValidPhoneForCountry('501234567', uae), true);
  assert.equal(isValidPhoneForCountry('1234', uae), false);
  assert.equal(formatInternationalPhone(uae, '50123-4567'), '+971 501234567');
  assert.equal(sanitizePhoneDigits('501234567999', uae), '501234567');
  assert.match(getPhoneValidationError(uae, 'additional phone number'), /United Arab Emirates/);
});
