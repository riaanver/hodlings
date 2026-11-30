import test from 'node:test';
import assert from 'node:assert/strict';
import { addDecimal, displayDecimal, parseQuoteInput, quoteIsFresh, quoteQuiz, nextSkill } from '../lib/quotes.ts';
import { learningOrder } from '../lib/practice.ts';

test('quote totals preserve provider precision and add fees on top of cost', () => {
  assert.equal(addDecimal('19.9999999999999999987359', '0.04'), '20.0399999999999999987359');
  assert.equal(addDecimal('99.84', '0.039936'), '99.879936');
  assert.equal(addDecimal('20', '0'), '20');
  assert.throws(() => addDecimal('NaN', '1'));
});

test('display rounds consistently without converting a nonzero tiny fee into zero', () => {
  assert.equal(displayDecimal('20.0399999999999999987359'), '20.04');
  assert.equal(displayDecimal('0.000000001'), '<0.000001');
  assert.equal(displayDecimal('9.9999999'), '10');
  assert.equal(displayDecimal('20.000000000'), '20');
});

test('quote requests reject unsafe identifiers, unsupported amounts and numeric ambiguity', () => {
  const assetId = '6ed20aa3-e8f2-490a-9626-b97b1e6496f4';
  assert.deepEqual(parseQuoteInput({ assetId, amount: '20.50' }), { assetId, amount: '20.50' });
  for (const amount of ['0', '-1', '1001', '1e2', 'NaN', '20.001', 20, '', null]) {
    assert.throws(() => parseQuoteInput({ assetId, amount }));
  }
  assert.throws(() => parseQuoteInput({ assetId: '../../orders', amount: '20' }));
});

test('practice fills require a recent preview and quiz choices stay distinct for zero fees', () => {
  const quote = { notional: '20', fee: '0', total: '20', asset: { currency: 'USDC' }, reviewUntil: '2026-11-29T20:00:00.000Z' };
  assert.equal(quoteIsFresh(quote, Date.parse('2026-11-29T19:59:59.999Z')), true);
  assert.equal(quoteIsFresh(quote, Date.parse(quote.reviewUntil)), false);
  assert.equal(quoteIsFresh({ ...quote, reviewUntil: 'invalid' }), false);
  const quiz = quoteQuiz(quote);
  assert.equal(new Set(quiz.choices).size, quiz.choices.length);
  assert.equal(quiz.choices[quiz.answer], 'The asset cost plus the quoted fee');
});

test('saved skills change suggestions and shorten the path while allowing a deliberate review', () => {
  assert.equal(nextSkill([]), 'ownership');
  assert.equal(nextSkill(['ownership']), 'fees');
  assert.equal(nextSkill(['fees', 'ownership']), 'exit');
  assert.deepEqual(learningOrder('fees', ['ownership']), ['fees', 'exit']);
  assert.deepEqual(learningOrder('ownership', ['ownership', 'fees', 'exit']), ['ownership']);
});
