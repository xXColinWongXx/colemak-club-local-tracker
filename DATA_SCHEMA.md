# Local attempt data schema

Each record in IndexedDB contains:

| Field | Meaning |
|---|---|
| `id` | Unique attempt identifier |
| `startedAt`, `completedAt` | ISO timestamps |
| `durationMs` | Actual attempt duration in milliseconds |
| `layout`, `keyboard`, `level` | Training configuration |
| `mode` | `words` or `time` |
| `targetWords`, `targetSeconds` | Selected test target |
| `completedWords` | Words finished during the attempt |
| `correctKeystrokes` | Correct keystroke count used for accuracy |
| `errorKeystrokes` | Error count used for accuracy |
| `totalKeystrokes` | Correct plus erroneous keystrokes |
| `backspaces` | Backspace presses |
| `wpm`, `grossWpm` | Gross words per minute based on total keystrokes / 5 |
| `netWpm` | Correct keystrokes / 5 per minute |
| `accuracy` | Correct / total keystrokes as a percentage |
| `completed` | `true` for finished tests, `false` for reset/abandoned tests |
| `keyErrors` | Counts grouped by the expected character |
| `actualErrors` | Counts grouped by the character that was typed |
| settings fields | Capital, punctuation, sentence, correction, and mapping state |
| `schemaVersion` | Record format version |

The JSON export wraps these records in an object with export metadata. CSV flattens the primary fields and stores `keyErrors` as JSON text in one column.
