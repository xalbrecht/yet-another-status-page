# Availability Report

The availability report (Verfügbarkeitsbericht, `/admin/verfuegbarkeitsbericht`, menu group **Availability**) shows how available the services were in a period. It is meant for management and product managers. Only accounts with the right `report.view` can open it (default: admin and product manager, see [Roles and Service Groups](./roles.md)). The page has two views, **Overall report** and **Group reports** (see [Views](#views)).

The report calculates from the status log (see [Recalculating Old Incidents](./status-log-maintenance.md)). It does not read incidents.

## Selection

All choices are on the page. Changing a selection reloads the page and puts the choice into the address, so a selection can be shared as a link. The two date fields for a custom period do not reload the page: choose "Custom period", enter the dates and click **Apply**.

| Field | Meaning |
|---|---|
| Period | a month, quarter, half year, year or a custom period (from and to, both days included) |
| Calculation | **One value for the period** (default) or **Mean of the monthly values** |
| Maintenance | A, B or C, see below. With B the maintenance time is part of the outage time and is named next to the outages in the ranking |
| Weakest services | 3 to 10, default 5 |
| Show maintenance time | shows or hides the maintenance line, no effect on the percentage |
| Include ended services | off by default. Adds services that have ended (see [Start, End and Deleting](./services.md)). They are marked in text and colour (see below) |

The previous period has the same length and directly precedes the selected one. A period that has not ended yet ends now and is marked as not complete.

## Views

Two tabs below the selection switch the view. The selection (period, calculation, maintenance) applies to both. The address holds the view (`view=groups`) and the group (`group=<id>`), so a group sheet can be shared as a link.

**Overall report:** key figures, the weakest services, the development over 12 months, a heat map by service group and a ranking of all services. The heat map shows 12 rows at once, further rows are folded in blocks of 12.

**Group reports:** a list of all groups on the left, weakest first. Each row shows a colored dot (the level of the heat map) and the availability of the group. The weakest group is selected when the view opens. A click shows the group sheet on the right:

| Block | Content |
|---|---|
| 1 | Development of the group over 12 months with the target line |
| 2 | The services of the group, weakest first, with availability and outage duration |
| 3 | Disruptions in the month by service: Severe Outage, Partial Outage and Impairment in hours. Only if the group had a disruption |
| 4 | Disruptions in the month by day: for every affected service on a day a narrow bar, the service name stands upright below it. Only if the group had an outage |
| 5 | Heat map of the services |

Blocks 3 and 4 show the **last month of the selected period**. For a quarter that is the third month, for a month that has not ended yet only the days up to now. Block 4 shows Partial Outage and Severe Outage only, because Impairment has no separate time segments in the calculation.

## Export

Above the tabs, links download the report. The selection of period, calculation and maintenance applies to the files.

| Link | Content |
|---|---|
| Download everything (ZIP) | PDF, Excel and all images of all groups |
| PDF | the overall report, then per group the whole group sheet as one image if it fits about one page (height up to 1.5 times the width), otherwise one image per block, notes at the end |
| Excel | the Excel file alone |
| Download this group only | in the group reports: the images of the selected group (a ZIP file without PDF and Excel) |

The ZIP file has one folder `verfuegbarkeitsbericht-<period>` with the PDF and the Excel file, the folder `gesamt` and a folder `gruppen/<group>`. File names have no umlauts or spaces. Two groups with the same name get the id appended.

- `gesamt`: `01-kennzahlen.png`, `02-entwicklung-12-monate.png`, `03-schwaechste-dienste.png`, `04-waermekarte-gruppen-<n>.png` (12 groups per image, the total row in every image), `05-dienste-schwaechste-zuerst.png` (the first 12 services).
- `gruppen/<group>`: `00-gruppenblatt.png` (all blocks below each other, block 4 with all days) and the blocks alone: `01-entwicklung-12-monate.png`, `02-dienste-schwaechste-zuerst.png`, `03-stoerungen-je-dienst.png`, `04-stoerungen-je-tag.png` (only the days with an outage), `05-waermekarte-dienste.png` (12 services per image, further images `05-waermekarte-dienste-2.png`, `-3` and so on). Block 3 is missing if the group had no disruption in the month, block 4 if it had no outage (a group with only an Impairment gets block 3 but not block 4).
- All images are PNG with a white background and 2000 pixels width.

The Excel file has three sheets. **Services** and **Outages** have a filter and a frozen header row, **Notes** has neither.

- **Services**: one row per service with group, target, value for the period and the 12 monthly values, then the columns Outage duration (min), Number of outages, Longest outage (min), Impairment (min), Within the maintenance window (SLA) (min) and Additional maintenance (min). A person can filter by "their" groups.
- **Outages**: one row per outage with service, group, start, end (`YYYY-MM-DD HH:mm`, in the time zone of the settings), duration in minutes and type.
- **Notes**: selection and footnotes.

An unknown value is an empty cell, not 0.

The images are drawn on the server from SVG. The image needs a font (`fontconfig` and `font-dejavu` in the `Dockerfile`), otherwise the images show no text.

## Active and ended services

A service is evaluated only between its start and its end. Time before the start or after the end counts neither as available nor as unknown, it is missing from the value.

- Without the switch the report lists the services that are active on the report date. Services that start in the future never appear.
- Every service shows two circles: **Active in the report period** (the lifetime of the service touches the period, even partly) and **Active today** (on the report date). A filled green circle with a check means yes, an empty ring means no. In images and PDF the filled circle is blue, because the images avoid green (red-green colour blindness).
- Ended services have a grey row and the text "ended on DD.MM.YYYY". A service that does not touch the period has no value ("–") and enters no mean.
- The number of services in the report counts only services that were active in the period.
- The switch is part of the address (`ended=true`) and applies to the files and the email. Excel has three more columns at the end of the sheet **Services**: Active in the report period, Active today, Ended on (date as `YYYY-MM-DD`).

## Sending by email

The button **Send by email** above the tabs sends the report to the recipients from the email settings. Enter them under **Email Settings**, field **Recipients of the availability report** (one address per line or separated by commas; empty means no dispatch). Invalid addresses are rejected when saving. The recipients are never taken from the address of the page. Only signed-in users can read the field.

- Click **Send by email**. The page names the recipients and asks for a second click on **Send now**. The selection of period, calculation and maintenance applies.
- Mail 1 holds the PDF and the Excel file. The images follow as ZIP files, one email per part, subject "Part i of n". One email holds at most 6 MB of attachments by default. The limit is the field **Size limit per email of the availability report (MB)** in the email settings (1 to 50 MB). Choose a value below the limit of your mail server: attachments grow by about a third in transit, so 6 MB fits a server that accepts 10 MB per email. If PDF and Excel together exceed the limit, nothing is sent and the page says so.
- The emails go out one after the other. Rendering takes about as long as the export, a dispatch takes up to a minute. Only one dispatch runs at a time.
- If the dispatch breaks off, the page names how many emails are out and offers **Send the rest** from the first email that did not arrive. This only works directly afterwards: reloading the page forgets the state. If the data of the report changed in between (for example a new status entry), the rest cannot be sent, because the emails already sent belong to an older state. The page then explains this and offers **Send again from the start**. The recipients receive all emails again, recognizable by "Part i of n".
- Messages and reasons: no recipients entered (link to the email settings), SMTP not set up, a dispatch already running, PDF and Excel too large, server not reachable.

## Availability

The share of the known time without Partial Outage and Severe Outage. Impairment counts as available and is shown as its own time. Time before the first log entry of a service is not counted. The value is rounded down to two decimals. The value of a group, and the total, is the mean of its services, every service weighted equally.

## Maintenance

The maintenance time comes **only from entered maintenances**, not from the service status Under Maintenance. It is the actual time as far as entered, otherwise the planned time:

| Case | Start | End |
|---|---|---|
| Completed, updates "In Progress" and "Completed" entered by hand | time of the update "In Progress" | time of the update "Completed" |
| Completed without updates (switched automatically) | planned start | planned end |
| Still running | as above | end of the period or now |
| Cancelled after it started | as above | time of the cancellation |
| Cancelled before it started, or only planned | no maintenance time | no maintenance time |

Example for a month of 31 days (44,640 minutes) with an outage of 90 minutes outside the maintenance and a maintenance of 600 minutes:

| Type | Maintenance counts as | Result |
|---|---|---|
| A (default) | available, outages during the maintenance do not count | 99.79 % |
| B | outage | 98.45 % |
| C | taken out of the total time | 99.79 % |

## Target

The availability target applies to a month. It is taken from the service, else from its group, else from the setting **Availability target** on the page **Availability report settings** (default 99 %). The key figure **Months with target met** counts the calendar months of the selected period whose value reaches the target. In the ranking, a service below its target is marked "below target".

## Footnotes

The report names how many incidents before the start of the status log are not clearly classified (counted as Partial Outage) and how many incidents have no service and are not considered.
