import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLeadRef } from '../../lib/leadRef.js';

test('lead reference accepts only L + digits', () => {
  assert.equal(parseLeadRef('L001'), 'L001');
  assert.equal(parseLeadRef('l42'), 'L42');
  for (const bad of [undefined, '', 'jane@example.com', '0871234567', 'L', 'L1234567', 'L001;x', ['L001']]) assert.equal(parseLeadRef(bad), '');
});
