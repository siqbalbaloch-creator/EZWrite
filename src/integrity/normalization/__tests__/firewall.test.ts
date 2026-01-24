import { describe, expect, it } from 'vitest';
import { assertNoSemanticMutation } from '../firewall';

describe('assertNoSemanticMutation', () => {
  it('allows whitespace-only differences', () => {
    expect(() =>
      assertNoSemanticMutation(
        'Line one\nLine two  ',
        'Line one Line two',
      ),
    ).not.toThrow();
  });

  it('throws when a word changes', () => {
    expect(() =>
      assertNoSemanticMutation('alpha beta', 'alpha gamma'),
    ).toThrow();
  });

  it('throws when a word is removed', () => {
    expect(() =>
      assertNoSemanticMutation('alpha beta', 'alpha'),
    ).toThrow();
  });
});
