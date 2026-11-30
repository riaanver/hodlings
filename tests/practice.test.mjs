import test from 'node:test';
import assert from 'node:assert/strict';
import { lesson, lessonOrder, readProgress, skills } from '../lib/practice.ts';

test('each chosen goal starts its own lesson without losing the other skills', () => {
  for (const skill of skills) {
    const order = lessonOrder(skill);
    assert.equal(order[0], skill);
    assert.deepEqual(new Set(order), new Set(skills));
    assert.equal(order.length, skills.length);
  }
});

test('changing the practice budget keeps quoted cost, fee, and correct answer consistent', () => {
  for (const budget of [20, 50]) {
    const quote = lesson('fees', budget);
    const total = quote.amounts.reduce((sum, [, amount]) => sum + Math.round(parseFloat(amount) * 100), 0);
    assert.equal(total, budget * 100);
    assert.equal(quote.choices[quote.answer], `${budget}.00 USDC`);
  }
});

test('only valid skills count toward restored progress, even with bad storage', () => {
  assert.deepEqual(readProgress('["fees", "fees", "trade-executed", "exit"]'), ['fees', 'exit']);
  assert.deepEqual(readProgress('{'), []);
});
