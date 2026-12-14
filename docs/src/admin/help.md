# Help

The application has a built-in help: **chapters and a FAQ** for the people who read the status page, and further chapters for the people who work in the admin panel. The texts are not part of the application code. They come from a **help folder** that the operator provides, so an installation can ship a manual that fits its own processes. The image contains a short neutral default help (four pages in German and English). It is used until the operator provides a folder of their own.

| Where | Address | Who sees it |
|-------|---------|-------------|
| Status page | `/help` (link **Help** in the header) | everybody, no sign-in |
| Admin panel | `/admin/help` (menu group **Help**) | accounts with at least one role, each account only the chapters whose right it has |

The link and the menu group appear only when there is at least one page the visitor may see. The help cannot be switched off.

## The help folder

| Setting | Meaning | Default |
|---------|---------|---------|
| `HELP_DIR` | Directory that holds the help folder | `help` in the working directory (`/app/help` in the image) |

The server reads the folder while it runs. A change is picked up without a restart: the table of contents (`index.json`) is read again as soon as its modification time changes, and the page files are checked again every 10 seconds. A text change in a page file is shown on the next request.

```text
help/
├── de/
│   ├── index.json        table of contents of the language
│   ├── lesen.md          one file per page
│   ├── faq.md
│   └── bilder/
│       └── legende.png   images, only next to the pages that use them
└── en/
    ├── index.json
    └── …
```

**Language.** One sub-folder per language, named like the language code (`de`, `en`, `fr`). The server shows the language of `DEFAULT_LANGUAGE` (see [Configuration](../getting-started/configuration.md#interface-language)). If that language has no `index.json`, the server uses `de`. Pages of two languages do not mix.

**Without a usable folder.** If `HELP_DIR` does not exist, is empty or has no `index.json` for the language, the server uses the default help of the image and writes one line to the log (it starts with `[help]` and names the folder). A mounted folder therefore never leaves the installation without a help.

## The table of contents `index.json`

```json
{
  "version": 1,
  "pages": [
    { "id": "lesen", "file": "lesen.md", "title": "Reading the status page", "audience": "public" },
    { "id": "faq", "file": "faq.md", "title": "Frequently asked questions", "audience": "public", "kind": "faq" },
    { "id": "grundlagen", "file": "grundlagen.md", "title": "Administration basics", "audience": "admin" },
    { "id": "konten", "file": "konten.md", "title": "User accounts and rights", "audience": "admin", "right": "users.manage" }
  ]
}
```

The order of `pages` is the order of the chapter list. Each page has these fields:

| Field | Required | Meaning |
|-------|----------|---------|
| `id` | yes | Identifier in the address (`/help/<id>`). Lower case letters, digits and `-`, up to 64 characters, starts with a letter or digit. Unique. |
| `file` | yes | Markdown file, relative to the language folder. Sub-folders are allowed (`kapitel/a.md`). No `..`, no absolute path, no `\`. |
| `title` | yes | Title in the chapter list and heading of the page. |
| `audience` | yes | `public` (status page, everybody) or `admin` (admin panel, accounts with a role). |
| `right` | no | Only for `admin`: a right from the [rights catalogue](./roles.md) (for example `users.manage`). Only accounts with this right see the page. Without `right`, every account with a role sees it. For `public` the field is ignored (with a log line). |
| `kind` | no | `page` (default) or `faq`. |

A broken entry is skipped and named in the log (`[help] …`), the other pages stay. A missing or invalid `index.json` makes the language fall back as described above. A page whose file is missing is left out until the file exists.

## Writing a page

Pages are Markdown (headings, lists, tables, links, images, code, emphasis).

- **Raw HTML is not rendered.** `<script>` and similar tags are shown as text.
- **Links** to `https:` and `mailto:` addresses and relative links work. Other schemes (`http:`, `javascript:`, `data:`) stay plain text.
- **Links between chapters** point to the Markdown file of the other page, relative to the current file: `[Accounts](konten.md)`, `[Accounts](../konten.md)` from a sub-folder. The server turns it into the address of the page (`/help/<id>` on the status page, `/admin/help/<id>` in the admin panel). Add `#heading-id` to reach a heading: `[Reset a password](konten.md#reset-a-password)`. A link to a page the reader may not see, or to a file that is not in `index.json`, shows only its text without a link. A full path (`/help/<id>`) still works for pages that are public.
- **Headings have an anchor.** The identifier is the heading text in lower case with letters and digits kept, spaces turned into `-` and other characters removed: `## Reset a password (admin)` becomes `#reset-a-password-admin`. A heading that occurs twice gets `-1`, `-2` for the later ones. Answers on a FAQ page have no anchors, because every answer is rendered on its own.
- **Images** are relative to the page file (`![Legend](bilder/legende.png)`). Allowed types: `png`, `jpg`, `jpeg`, `gif`, `webp`, `svg`. The server delivers an image only if the text of a page the visitor may see includes it. An image of an `admin` page is never delivered to a visitor who is not signed in. Every other file of the folder (Markdown, JSON, scripts) is never delivered.

## The FAQ

A page with `"kind": "faq"` is a list of questions. Every heading of level 2 (`## Question`) is one question, the text below it is the answer. Text before the first question is shown as an introduction. A FAQ page without a heading of level 2 shows only its text. A heading counts as a question when it stands at the top level of the file: `##` with up to three spaces of indentation, or a line of text underlined with `---` (Markdown treats that as a level 2 heading, too). A `##` inside a code block, list or quote is part of the answer. Markdown in the question (bold, code, links) is shown as plain text. Two questions with the same wording are both kept.

```markdown
Answers to frequent questions.

## How current is the page?

The “Last updated” bar shows when the data was last fetched.

## I do not receive a confirmation email. What can I do?

Look in the spam folder first.
```

## Contacts

The help can show a list of contacts, for example a general address for questions and the people who maintain the status page. The administrator keeps the list in the site settings, on the tab **Help** (right `settings.manage`). The list is not part of the help folder, so it changes without a new delivery.

| Field | Meaning |
|-------|---------|
| Label | What the contact is for, for example “Report a disruption”. Required. |
| Name | Person or office. |
| Email | Shown as a link. An address with spaces, brackets, `?`, `&` or `#` is shown as plain text. |
| Phone | Shown as text. |
| Note | For example when the contact can be reached. |
| Visibility | **Public**: every visitor sees the entry, for general addresses. **Internal**: only accounts with at least one role, for persons. |

Every entry needs a label and at least a name, an email address or a phone number. The order of the list is the order in the help. In the help, an internal entry shows the word “internal” behind its label.

**Where the list appears.** A page of the help folder shows the list where it holds the line

```text
<!-- kontakte -->
```

The line stands alone, with up to three spaces in front. The server replaces it with the section “Contacts” (“Ansprechstellen” in German) when the page is read. The default help carries the line at the end of the pages “Reading the status page” and “Administration basics”. Notes:

- The line has no effect inside a code block, inside a text line, and on a page with `"kind": "faq"`. It is removed there.
- Without a contact the visitor may see, the line disappears together with the heading. The page stays usable.
- Visitors of the status page see only public entries. The search list and the page `/help` follow the same rule, the server decides, not the browser. On `/help` the server looks up the signed-in account only if the list contains an internal entry.
- The settings interface returns the list only to accounts with a role. Anonymous requests receive the settings without the field.
- Text in the fields is shown as text. Markdown characters (`*`, `[`, `<`) in a name or note have no effect.

## Legend

A page of the help folder can show the legend of the levels (operational, maintenance, impairment, partial outage, severe outage) where it holds the line

```text
<!-- legende -->
```

The line stands alone, with up to three spaces in front. The server replaces it with the same card that the status page shows: the five levels with their symbols, three of them with a short explanation. The texts come from the translations of the application (`status.*` and `legend.*`) and follow the language of the help. The default help carries the line in the section “Levels” of the page “Reading the status page”. Notes:

- The line has no effect inside a code block, inside a text line, inside a quotation and when written in capitals. It is shown as text there. On a page with `"kind": "faq"` it is removed. A page may hold the line several times, the card appears at every place.
- The card does not depend on the settings of the status page (`Show the legend on …`, “Place of the legend”). The line alone decides, and there is no setting for it.
- The card is not part of the search list. The legend of the status page stays as it is.

## Search

The chapter list has a search field. Typing filters the chapters at once, by title and text. The browser loads the search list when the field gets the focus. The server builds this list only from the pages the visitor may see, so a search never reveals a chapter the account has no right for. A request to a page, an image or a search list that the visitor may not see gets the same answer as one for something that does not exist.

## Providing the folder

| Situation | How |
|-----------|-----|
| Docker | Mount the folder and set the variable, for example `./help:/app/help-custom:ro` with `HELP_DIR=/app/help-custom` |
| Helm | `extraVolumes` and `extraVolumeMounts` for the folder, `extraEnv` for `HELP_DIR` (see [Helm](../getting-started/helm.md#help-folder)) |
| Local development | `help/` of the repository is read, or set `HELP_DIR` in `.env` |

Check a folder before you roll it out: start the application and open `/help`. The log names every skipped entry with a line that starts with `[help]`.
