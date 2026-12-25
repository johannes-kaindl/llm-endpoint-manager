// vendored from code-kit@0.148.1, src/ts/pure/fold-case.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** A name or key as a case-insensitive, composition-insensitive file system compares it: decomposed, then lower, upper, lower, then composed.
 *
 *  Decomposed first, because a Greek letter with diaeresis and accent (`ΐ`, `ΰ`) has no composed capital: folded from NFC, `ΐ` and `Ϊ́` were two
 *  keys up to 0.145.0. Measured 2026-12-24 over all code points, and letters with one and two marks (1.3 million strings): no two strings that were one
 *  key are two now. The one exception found is an iota subscript that carries a further mark, against the letter iota with that mark (`ᾳ̣`, `αι̣`): two keys
 *  now, two names on APFS. APFS agreed on every pair tried (those, the letters above, sharp s, a ligature, `İ`).
 *
 *  The leading lower matters for exactly one character. `s.toUpperCase().toLowerCase()` alone leaves the capital sharp s
 *  (U+1E9E) as `ß`, while `ß`, `ss` and `SS` all end as `ss`; with the extra step all four are one key. Measured 2026-10-30
 *  over all 1,112,064 code points (after NFKC, as `folder-scope` reads names): U+1E9E is the only one where the two differ,
 *  and the final-sigma cases (`ΟΔΟΣ`, `Οδοσ`, `AΣ`) come out the same.
 *
 *  Not Unicode case folding and not locale-aware (the dotted capital I stays two code points). It is the key to compare
 *  names with, not a string to show a person. Origin: `filesystemName` in `folder-scope` stood alone with the gap; docs-mirror
 *  wrote the corrected line again as `foldKey` (Gegenleser 2026-10-30). Pure, no import, no I/O, linear in the input. */
export function foldCase(s: string): string {
  return s.normalize("NFD").toLowerCase().toUpperCase().toLowerCase().normalize("NFC");
}
