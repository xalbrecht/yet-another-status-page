# Ticker and Environment Label

The **ticker** shows one line of text as a moving band at the top of the page. Use it for a daily message ("Maintenance on the mail system today from 6 pm to 8 pm") or a notice such as "This site is under construction". The **environment label** is a separate violet line that marks a test or development system.

Both are set under **Configuration → Ticker** in the admin panel. The page and the menu entry appear only for accounts with the right `ticker.manage` (default: admin only, see [Roles and Service Groups](./roles.md)). An admin can give the right to a role, for example the service desk, without giving access to the website settings.

## The ticker

| Field | Meaning | Default |
|-------|---------|---------|
| Show ticker | Switches the ticker on or off. The text stays saved when it is off. | off |
| Text | One sentence in one line, up to 280 characters. Line breaks become spaces. | empty |
| Style | Information (blue), Note (yellow), Warning (red), Success (green), Neutral (grey). The colours are fixed and have a contrast of at least 4.5:1 in the light and the dark design. | Information |
| Speed | Slow (40 px/s), Normal (70 px/s), Fast (110 px/s) | Normal |
| Show on … | The start page (also the help and the pages to confirm, change and cancel notifications), the pages of incidents and maintenances, the history, the admin area | all four |
| Dismissible | Visitors can hide the ticker until the end of the session. A new text or style appears again. | on |
| Show from / until | Period in which the ticker appears. Empty means no limit. Outside the period nothing appears, the ticker stays saved. | empty |
| Link | Optional. The whole text is a link. Only `https://`, `http://` and paths of this site starting with `/` are accepted. | empty |

How the text is shown:

- Texts of **up to 70 characters** stay still in the middle. A moving band with a short text would show mostly empty space.
- Longer texts **move** from right to left. The band is plain CSS, it needs no script and no refresh. The server draws the text with the page, so it does not flicker in after loading.
- **Mouse over the band or keyboard focus pauses it.**
- With the browser setting "reduce motion" (`prefers-reduced-motion`) the text stands still, wraps and appears once.
- Screen readers read the text once (`role="status"`). The copies that make the band run are hidden from them and cannot be reached with the Tab key.
- The ticker is evaluated when the page is rendered. A page that stays open picks up a change at its next refresh (automatic refresh: Site Settings, tab "Refresh").

"Dismissible" works with a session cookie `ticker_dismissed`. It holds a short code of the text and the style, so a changed text shows the ticker again. The ticker stays visible to everybody who has not dismissed it.

## The environment label

| Value | Shown as |
|-------|----------|
| None (default) | nothing |
| Test system | violet line "TEST SYSTEM" |
| Development system | violet line "DEVELOPMENT SYSTEM" |

The line stands above the ticker on **every page of the status page and the admin area**. It cannot be dismissed and does not depend on the ticker, its text or its period. Its colour (violet) is not used by any ticker style, so the two never look alike.

The setting is stored in the **database**. When you copy a database to another environment, for example from production to a test system, the label comes with it. Set it again after the copy, or check it first, so that a production site is never marked as a test system.

## API

The global `ticker` is readable and writable through the REST API (`/api/globals/ticker`) only for accounts with the right `ticker.manage`. The status page and the admin panel read it internally. The public API does not return it.
