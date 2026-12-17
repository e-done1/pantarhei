import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildAvailableLetters,
  extractInitialBucket,
  isCompactKeyboardViewport,
  isNoteExpandable,
  matchesInitialLetter,
  shouldAutoFocusSearch,
} from "../src/utils/tabletSearch.ts";

test("1. A–Z quick-jump bucket extraction handles diacritics, punctuation, numeric/symbols, and sorting", () => {
  assert.equal(extractInitialBucket("Strega Plus"), "S");
  assert.equal(extractInitialBucket("Éthiopie Worka"), "E");
  assert.equal(extractInitialBucket(' "Sey Light" '), "S");
  assert.equal(extractInitialBucket("18g Blooming"), "#");
  assert.equal(extractInitialBucket(""), "");

  const letters = buildAvailableLetters([
    "Worka",
    "Éthiopie Guji",
    "1Zpresso Shot",
    "Apricot Bloom",
    "",
  ]);
  assert.deepEqual(letters, ["A", "E", "W", "#"]);

  assert.equal(matchesInitialLetter("Éthiopie Guji", "E"), true);
  assert.equal(matchesInitialLetter("Worka", "E"), false);
  assert.equal(matchesInitialLetter("1Zpresso Shot", "#"), true);
  assert.equal(matchesInitialLetter("Anything", null), true);
});

test("2. isNoteExpandable detects long or multiline profile descriptions", () => {
  assert.equal(isNoteExpandable(undefined), false);
  assert.equal(isNoteExpandable(""), false);
  assert.equal(isNoteExpandable("Classic 9 bar flat extraction."), false);
  assert.equal(isNoteExpandable("Line 1\nLine 2\nLine 3"), true);
  assert.equal(isNoteExpandable("A".repeat(91)), true);
});

test("3. isCompactKeyboardViewport and shouldAutoFocusSearch detect soft-keyboard and touch viewports", () => {
  assert.equal(isCompactKeyboardViewport(420, 800), true); // Soft keyboard shrunk visualViewport
  assert.equal(isCompactKeyboardViewport(520, 520), true); // Short landscape tablet/phone
  assert.equal(isCompactKeyboardViewport(900, 900), false); // Normal desktop viewport

  // In Node test environment (non-touch), desktop autofocus helper defaults to true,
  // while coarse pointer / maxTouchPoints > 0 disables autofocus.
  assert.equal(shouldAutoFocusSearch(), true);

  const prevWindow = (globalThis as any).window;
  try {
    (globalThis as any).window = {
      matchMedia: (q: string) => ({ matches: q.includes("pointer: coarse") }),
    };
    assert.equal(shouldAutoFocusSearch(), false);
  } finally {
    (globalThis as any).window = prevWindow;
  }
});
