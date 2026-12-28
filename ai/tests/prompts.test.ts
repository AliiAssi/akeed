import { expect, test } from 'vitest';
import { PROMPTS_ID } from '../evaluation/evaluate.ts';
import { CHECK_READ, FIRST_READ } from '../src/core/prompts.ts';

const shape = (prompt: string) => JSON.parse(/\{.*\}/s.exec(prompt)?.[0] ?? '') as Record<string, unknown>;
const line = (prompt: string) => Object.keys((shape(prompt).lines as object[])[0] ?? {});

test('both prompts ask for the same values', () => {
  expect(Object.keys(shape(FIRST_READ)).sort()).toEqual(Object.keys(shape(CHECK_READ)).sort());
  expect(line(FIRST_READ).filter((key) => key !== 'description').sort()).toEqual(line(CHECK_READ).sort());
});

test('both prompts carry the rules', () => {
  for (const prompt of [FIRST_READ, CHECK_READ]) {
    expect(prompt).toContain('Do not guess.');
    expect(prompt).toContain('even if the\n  invoice does not add up');
  }
});

test('the prompts are still those of the evaluation', () => {
  // Changed them on purpose? Then the old results are no longer comparable: write the new id here.
  expect(PROMPTS_ID).toBe('a63c77cf');
});
