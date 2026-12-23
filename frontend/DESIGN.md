# ARAMS interface: design direction

Reading this as: a research record system for UTHM lecturers, TDPPs and administrators, set like
an academic publication list. Dial: ENERGY 2 / RHYTHM 2 / MOTION 1.

## The idea

ARAMS holds people's published work, so records are set the way scholars already read them: as
entries in a list of works, with the title in a serif and the date hanging in the margin.

**Identity motif: the hanging margin.** Every list and form shares one left column. It holds what
you scan by: the year of a work, how long a submission has waited, a target's deadline, the date
of an event. The content sits to its right. On a phone the margin moves above the entry.

## Decisions and reasons

| Decision | Reason |
|---|---|
| Crest blue `#2b3990`, with silver-blue neutrals | It is the colour of the UTHM shield. |
| One accent, crest red `#c0151b` | It marks what needs a person: a returned record, a missing date, a final action. Nothing else is red. |
| No green for "approved" | Approval is the normal end state. A filled blue mark says it, and red stays the only alarm. |
| Source Serif 4 for titles, Source Sans 3 for the interface | The serif was drawn for long scholarly text. The sans is its companion. Both are served by ARAMS itself, so no request leaves the university's network for a font. |
| Navigation as index tabs under a white masthead | Lists of works need the full width. A tab that joins the page shows where you are without a sidebar. |
| Status is a mark and a word | The marks fill in as a submission moves forward, so they read without colour and in print. |
| Rules and space, not cards | Entries belong to one list. Boxing each would hide that. |
| Radius of 3px on controls only | It separates things you can press from things you read. |
| No shadow except on dialogs and the account menu | Only those lie above the page. |
| Light theme only | The work is daytime office work beside paper documents, and pages are printed. |
| No icons | Every action here is a specific verb. A word is clearer than a glyph. |

## Each screen answers one question

| Screen | Question |
|---|---|
| Home | What is waiting for me? |
| My research | What have I recorded, and where is each item? |
| A record | Is this correct, and what happens next? |
| Validation | Which submission has waited longest? |
| KPI | Which target is at risk? |
| Analytics | How is output changing, and what is it made of? |
| Administration | Which unit has nobody to validate? |

## Rules for copy

Plain sentences and specific verbs. No em dashes. An empty list says why it is empty and what
fills it. An error says what failed and what to do. A number appears only if the API returned it.

## Working with the tokens

Tokens are declared in `src/index.css` under `@theme`. Use the utilities Tailwind generates from
them: `text-ink-2`, `bg-mist`, `border-rule`. Never write `text-[--color-ink-2]`: Tailwind 4
compiles that to an empty rule without a warning, which once left the whole interface without
colour. `src/test/tokens.test.ts` fails if the pattern returns.
