import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { toAutocompleteChoices } from '../src/utils/functions/toAutocompleteChoices.js';


describe('toAutocompleteChoices', () => {
    const values = (names: string[], typed: string) => toAutocompleteChoices(names, typed).map((choice) => choice.value);

    it('keeps the values that contain what is typed, ignoring case', () => {
        assert.deepEqual(values(['Lofi Radio', 'Jazz', 'chill lofi'], 'LOFI'), ['Lofi Radio', 'chill lofi']);
        assert.deepEqual(values(['a', 'b'], ''), ['a', 'b']);
    });

    it('stays within what Discord accepts', () => {
        const many = Array.from({ length: 30 }, (_, index) => `station ${index}`);

        assert.equal(values(many, 'station').length, 25);
        assert.deepEqual(values(['x'.repeat(101), 'x'.repeat(100)], 'x'), ['x'.repeat(100)]);
    });
});
