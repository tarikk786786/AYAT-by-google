# AYAT Persistent Schedule Worker Leases

AYAT's recurring schedules share the existing Python daemon worker but use a separate SQLite lease from interactive tasks.

- Due schedules are claimed atomically inside `BEGIN IMMEDIATE`.
- A claim records the worker ID and a five-minute expiry; a second worker skips an unexpired claim.
- The worker processes one due schedule per poll tick, limiting the time other due schedules remain leased while a previous one is executing.
- Each schedule is planned through the AYAT task planner. Only read-only tools are allowed for recurring schedules; a non-read-only plan is recorded as blocked and must be submitted as an interactive task for owner approval.
- The run result, next cron time, last status and last error are recorded with the lease release in one SQLite transaction.
- If the process disappears before it records a result, the lease expires and another worker can recover the schedule. Because recurring routines are read-only, an interrupted run may be repeated; this is recovery, not a guarantee of exactly-once execution.

Schedule lease state is exposed through the existing schedules bridge response. No Redis, hosted scheduler, or paid job service is required.
