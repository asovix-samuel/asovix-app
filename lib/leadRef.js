// A lead reference (L001, L002, ...) ties a manually sent payment link to a row in the lead tracker.
// Only this shape is accepted, so a name, email or phone number can never travel in the link.
export const parseLeadRef = (value) =>
  typeof value === 'string' && /^l\d{1,6}$/i.test(value) ? value.toUpperCase() : '';
