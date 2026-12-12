const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_PATTERN = /^[a-z0-9._]{3,20}$/;

exports.isBlank = (value) => value === undefined || value === null || String(value).trim() === '';

exports.isEmail = (value) => typeof value === 'string' && EMAIL_PATTERN.test(value.trim());

exports.isValidUsername = (value) => typeof value === 'string' && USERNAME_PATTERN.test(value.trim().toLowerCase());

exports.normalizeEmail = (value) => String(value ?? '').trim().toLowerCase();

exports.normalizeUsername = (value) => String(value ?? '').trim().toLowerCase();

exports.text = (value) => String(value ?? '').trim();
