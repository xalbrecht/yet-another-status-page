# Recalculating Old Incidents (Status Log Maintenance)

The status log (Statusprotokoll) lists every change of a service status with its time. The situation overview and the availability report calculate from it. The page **Recalculate old incidents** (Alte Störungen nachrechnen, `/admin/protokoll-pflege`, menu group **Helper functions**, admins only) has two functions. Both show a **preview** first. **Run** becomes available only after a preview and asks for a confirmation.

## Switching the page off

An installation that receives its status log from a checked source (for example from a cleaned-up test installation) or that must not change its figures any more can switch this page off. Set the environment variable `DISABLE_STATUS_LOG_MAINTENANCE=true` and restart the application. The variable has no default: without it the page stays active.

- The menu entry **Recalculate old incidents** disappears. The status log itself stays in the group **Helper functions**. A direct call of `/admin/protokoll-pflege` shows only a notice.
- `POST /api/status-log/rebuild` and `POST /api/status-log/convert-maintenance` answer with HTTP 403 and the code `status-log-maintenance-disabled`, also for signed-in users. The block applies on the server, not only in the interface.
- The situation overview and the availability report read the status log as before. Only changing it is blocked.

To switch the page on again, remove the variable and restart. With Helm, set the variable under `extraEnv` in `values.yaml`.

## Reconstruction

The status log starts with the first status change that is recorded in operation. For the time before, the history is calculated from the incidents and stored as entries with the source **Reconstructed from incidents**. Entries from operation are never changed.

Run the reconstruction again after you have reworked incidents. It deletes the reconstructed entries and builds them again from the current incidents. The preview shows the number of entries before and after, how many incidents fall under each classification and how many incidents are not clearly classified or have no service.

An incident is classified as follows:

1. A classification set by hand on the incident (**Classification for the availability report**, Einordnung für den Verfügbarkeitsbericht) always applies: No impact, Impairment, Partial Outage or Severe Outage. It counts as clear.
2. With **Automatic** (the default), the rules from the availability report settings decide (see below). If no rule matches, or if there are no rules, the incident counts as Partial Outage and is reported as not clearly classified.

### Rules for the automatic classification

The rules are on the page **Availability → Availability report settings** (Verfügbarkeit → Einstellungen Verfügbarkeitsbericht), field **Classify old incidents automatically**. Only administrators see the page. Changed rules take effect when you start the reconstruction on this page. Each rule has four parts:

| Part | Values |
|---|---|
| Searches in | Title, or the text of all updates of the incident |
| Condition | contains, or starts with |
| Words | Words or phrases, separated by commas. One of them is enough |
| Counts as | Maintenance, No impact, Impairment, Partial Outage or Severe Outage |

The rules apply from top to bottom, the first matching rule decides. Upper and lower case do not matter. Example:

| Nr. | Searches in | Condition | Words | Counts as |
|---|---|---|---|---|
| 1 | Title | contains | maintenance | Maintenance |
| 2 | Text of the updates | contains | slow, loading time | Impairment |
| 3 | Title | starts with | major outage | Severe Outage |

| Incident | Result |
|---|---|
| "Major outage of service A", update "The service is not reachable." | Severe Outage (rule 3) |
| "Major outage of service A", update "Pages are slow." | Impairment (rule 2 comes first) |
| "Problem with service B" | Partial Outage, not clearly classified (no rule matches) |

A new installation has no rules. The rules are used only by the two functions on this page and by the footnote of the availability report. They never change a new incident: for the time after the status log started, the status set in operation counts. Changed rules take effect when you run the reconstruction again.

The reconstruction never runs by itself. It starts only with **Run** on this page.

The incident field **Impact on affected services** does not take part in the classification. It sets the status of the affected services while the incident is open, see [Incidents](./incidents.md#impact-on-affected-services).

## Maintenances entered as incidents

Maintenances that were entered as incidents are turned into maintenances. This affects resolved incidents that the rules above classify as **Maintenance**:

| Maintenance | Value |
|---|---|
| Title, affected services | as on the incident |
| Planned start | start of the incident |
| Planned end and completed at | time of the update "Resolved" |
| Status | Completed |
| Updates | the incident updates with their times, "Resolved" becomes "Completed", all others "In Progress" |
| Description | "Übernommen aus Störung <short ID> (Vorgängerverfahren)" |

No notification drafts are created. The incident is deleted afterwards and the status log is reconstructed again. Service statuses set by hand stay unchanged. Only incidents created **before the first operation entry of the status log** are converted, so a real incident entered later that matches a maintenance rule is never touched. Open incidents, incidents with a classification set by hand, incidents created after the status log started and incidents resolved before they started (end before start) are skipped and listed with the reason.

If a run is interrupted, run it again: a maintenance with the same title and start that already exists is not created twice. If only the reconstruction fails after the conversion, the page says so. Run the reconstruction again.

**Back up the database before running.** Deleting the incidents cannot be undone, and the application does not create a backup itself: the person who operates the server has to do it. **Run** stays locked until a preview was shown and the checkbox **The database was backed up** is ticked.
