# references-query exploratory probes

Unscripted probes for the Tester. A confirmed finding is promoted to `functional.md` as a new `F-`
case (keep the origin note); it is never fixed by editing a pin.

- Probe the boundary of `-MaxBytes`: exactly at 131072 (allowed) and one byte above (refused).
  Record the emitted byte count against the cap for each mode -- is the cap enforced on BYTES or on
  characters? The files carry em dashes and arrows, so the two differ.
- Probe `-Id` at the first record and the last record: does the first record's body start at its
  heading, and does the last record stop at EOF rather than running to the end of the file?
- Probe `-Grep` with a pattern that matches a heading only, a body only, and neither. Does the total
  count records (not lines)? Is a zero-match run exit 0?
- Probe a declared-but-unread argument: `-Context` with `-Index`, `-Id` with `-Grep`. Does the tool
  refuse (exit 2) or silently ignore the extra argument? A silent ignore is the "never a silent
  default" contract broken.
- Probe `-Store` with a path that does not exist, and with a path to a directory. Both should be
  exit 2 with the path named, never an empty answer.
- Probe determinism: run the same invocation twice and compare byte counts. A differing count means
  the row ordering is unstable (a hash-ordered set), which makes every index reading unstable.
- Probe the truncation line's arithmetic: `TRUNCATED: showing X of N` -- is X the number of records
  actually shown and N the total in the store? A truncated index whose N is the shown count would
  hide the real population.
- Probe the skill's own claim: does `SKILL.md` name the exact invocation of each mode, the refusal,
  the cap and the citation form (by id)? A skill that paraphrases the CLI sends a role to a command
  the script does not accept.
