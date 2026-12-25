# Changelog

## Unreleased

Method 1.4.0.

- Same results as before. The version moves together with the AskCrawl API, where a before-and-after comparison over several prompts now needs 24 distinct answers on each side instead of 30. This package does not compare batches, and a rate still needs 30.

## 0.2.0 (2026-12-11)

Method 1.2.0.

- Answers to the same prompt with identical text (after trimming and collapsing whitespace) count once in the interval and in `enough`. Some platforms return the very same answer many times in a row; counting each copy made the interval far too narrow (8 identical answers gave [0.68, 1]). `value` is unchanged.
- New fields: `distinct_sample_size` on every rate, `distinct_answers` and `duplicate_note` on every row.

## 0.1.1 (2026-12-06)

- README: a Chinese summary (中文说明) and an example with real AI answers from the `askcrawl` public demo key, with its real output.
- Package description and keywords updated. No code changes.

## 0.1.0 (2026-12-03)

- First release.
