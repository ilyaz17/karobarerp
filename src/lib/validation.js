const gstinCharacters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const gstinPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const panPattern = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function hasValidGstinCheckCharacter(gstin) {
  let sum = 0;
  for (let index = 0; index < 14; index += 1) {
    const value = gstinCharacters.indexOf(gstin[index]);
    const product = value * (index % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  const expected = gstinCharacters[(36 - (sum % 36)) % 36];
  return gstin[14] === expected;
}

export function validateGstin(value) {
  const gstin = (value || "").trim().toUpperCase();
  if (!gstin) return "GSTIN is required";
  if (!gstinPattern.test(gstin)) return "GSTIN format is invalid";
  if (!hasValidGstinCheckCharacter(gstin)) return "GSTIN check character is invalid";
  return "";
}

export function validatePan(value) {
  const pan = (value || "").trim().toUpperCase();
  if (!pan) return "PAN is required";
  if (!panPattern.test(pan)) return "PAN format is invalid";
  return "";
}

export function validateTaxDetails({ gstin, pan }) {
  const errors = {};
  const gstinError = validateGstin(gstin);
  if (gstinError) errors.gstin = gstinError;
  const panError = validatePan(pan);
  if (panError) errors.pan = panError;
  if (!gstinError && !panError && gstin.trim().toUpperCase().slice(2, 12) !== pan.trim().toUpperCase()) {
    errors.pan = "PAN must match the PAN embedded in the GSTIN";
  }
  return errors;
}
