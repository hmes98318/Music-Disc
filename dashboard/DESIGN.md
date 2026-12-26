# Dashboard design

An operations panel for one bot, in the dark theme of the Discord app. The colour values follow the 2023-era
Discord client; they are not taken from an official specification.

## Principles

1. **Design before density.** Comfortable sizes and spacing; a page that does not fit scrolls. Never shrink the
   interface to fit more in.
2. **Each figure once.** No strip of highlights or summary at the top of a page: a figure lives in the section it
   belongs to.
3. **Colour means state.** Normal values stay neutral; warnings and failures are coloured.
4. **Cards group a subject.** Not every value needs a box, and a box never holds another.

## Cards

- One card (`PageSection` or `.card`) for one subject, with its title inside. No border, no shadow.
- One level only: inside a card, rows are separated by lines, not by boxes.
- Never one card per figure.
- A list page is one table in one card. Figures about the whole list sit above it as plain label and value
  pairs, not in the table's card and not in cards of their own.

The dashboard reads in this order: system information and guild overview side by side, runtime, playback errors,
then the standard and privileged intents side by side.

## Colours

Defined in `app/assets/css/main.css`; use the token names, not the values.

| Token                  | Value     | Use                                              |
| ---------------------- | --------- | ------------------------------------------------ |
| `float`                | `#111214` | Tooltips                                         |
| `deep`                 | `#1e1f22` | Inputs, console, login background                |
| `surface`              | `#2b2d31` | Sidebar, cards, dialog footer                    |
| `bg`                   | `#313338` | Page background                                  |
| `hover` / `selected`   | `#35373c` / `#404249` | Row hover / current navigation item  |
| `line` / `line-strong` | `#3f4147` / `#6d6f78` | Dividers / emphasised borders        |
| `header`               | `#f2f3f5` | Titles, figures                                  |
| `text`                 | `#dbdee1` | Body text                                        |
| `sub`                  | `#b5bac1` | Labels, column headers                           |
| `muted`                | `#9aa1aa` | Metadata, hints. Not on `selected`               |
| `blurple`              | `#5865f2` | The primary button, BOT tag, avatar fallback     |
| `link`                 | `#00a8fc` | Links, the focus outline                         |
| `online` / `warning` / `danger` / `offline` | `#23a55a` / `#f0b232` / `#f23f43` / `#80848e` | State dots and bars |
| `online-text` / `danger-text` | `#3ccb7f` / `#fa777c` | State as text                          |

Text reaches 4.5:1 on the surfaces it is used on. `danger` and `offline` are for dots, bars and icons only
(3:1); text uses `danger-text` or `sub`. Do not put `muted`, `link` or `danger-text` on `selected`.

## Type, spacing, shape

- Noto Sans with the system CJK fonts; monospace for IDs, commits and logs. Numbers that change use
  `tabular-nums`.
- The root font size stays at 16px, so that every `rem` keeps its meaning. Body text is 14px.
- Sizes: 30 (login title), 24 (large figures), 20 (page title), 14 (body, tables, section titles), 13 (hints,
  logs). Nothing smaller than 12.
- Page padding 32px (16px below `md`), card padding 24px (20px), 24px between cards.
- Table rows 56px, buttons and fields 40px, navigation items 44px.
- Radius: 4px for buttons and fields, 8px for navigation and dialogs, 12px for cards; round only for avatars and
  status dots.
- Shadows only on layers that float (dropdown list, dialog, toast, tooltip, login).

## Layout

- A 240px sidebar; below `md` it becomes a drawer behind a top bar.
- Every page is an `AppPage`: the title (with its state and a line of description), the actions, then the content.
  Actions wrap to a second line before the title is squeezed. `flush` hands the rest of the window to a list or
  console.
- Page content is at most 1440px wide and centred; the consoles (logs, local node) use the whole window.
- Tables drop their less important columns as the window narrows. What is dropped stays reachable on the detail
  page or in the expanded row.

## Components

| Need                            | Component                                                |
| ------------------------------- | -------------------------------------------------------- |
| Page frame                      | `AppPage`                                                |
| A subject of a page             | `PageSection` (a titled card)                            |
| A large figure in a card        | `StatFigure`                                             |
| Label and value pairs           | `KeyValueList`                                           |
| State                           | `StatusDot`, `ShardStatusBadge` (dot and word, no pill)  |
| Freshness of the data           | `LiveStatus`                                             |
| Snowflake                       | `CopyId` (always in full)                                |
| Copying to the clipboard        | `CopyButton`                                             |
| Link to another site            | `ExternalLink` (the icon shows on hover)                 |
| Usage with a real upper limit   | `ProgressBar`                                            |
| Confirmation                    | `ConfirmModal` through `useConfirm`                      |
| How an operation went           | A toast through `useToast`, drawn by `ToastStack`        |
| Choosing one of several         | `FilterSelect`, never a native `select`                  |

Buttons: one `btn-primary` per view at most; `btn-secondary` for other actions; `btn-danger` (outline) for a
destructive action on a page, with the filled red left to the dialog that confirms it; `btn-warning` (outline)
for one that interrupts the service without destroying anything, such as maintenance mode.

A figure that is normally near its limit, such as the V8 heap against its current size, gets a `neutral` bar.

## States

- Loading: a spinner in place of the content, on first load only. A refresh never blanks the page.
- Empty: one line of `muted` text where the content would be.
- Failed refresh: keep the last data and mark it out of date in `LiveStatus`.
- The result of something a person did: a toast in the corner, never a line in the page. Good news leaves after
  four seconds; warnings and errors stay until closed. A running operation is one toast with a spinner that
  turns into its outcome.
- Attention: a `notice` next to what it is about, for a condition that lasts. Table rows get a coloured left edge (`row-warning`,
  `row-danger`).
- Disabled features say why and how to enable them.

## Accessibility and languages

- Every action works from the keyboard and shows the focus outline. A clickable row also holds a real link or
  button.
- Icon-only buttons have a label. State is never told by colour alone.
- Dialogs open with the focus on the cancel button, keep it inside, close on Escape and give it back.
- No hard-coded text: every string is in all locale files. Check layouts with a long language (`ru-RU`,
  `sr-RS`) as well as `zh-TW`.
