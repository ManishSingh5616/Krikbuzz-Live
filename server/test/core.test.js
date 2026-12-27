import test from 'node:test';
import assert from 'node:assert';
import { score } from '../src/match.js';
import { abusive } from '../src/ai.js';

test('wides add runs but not balls', () => {
  assert.deepStrictEqual(score([{ runs: 4 }, { runs: 1, extra: 'wide' }, { runs: 0, wicket: true }]),
    { runs: 5, wickets: 1, overs: '0.2', runRate: 15 });
});
test('word list blocks abuse', async () => assert.strictEqual(await abusive('you idiot'), true));