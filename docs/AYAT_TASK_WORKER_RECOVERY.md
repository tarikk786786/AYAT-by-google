# AYAT Background Task Recovery

AYAT's SQLite-backed task worker uses a process-unique lease for every claimed task.

## Lifecycle

- A task is claimed inside a SQLite `BEGIN IMMEDIATE` transaction. The state changes from `queued` to `planning`, the attempt counter is incremented, and an expiring owner lease is recorded.
- During planning and each verified step, the current worker renews the lease.
- A second worker cannot claim a task already leased by the first worker.
- A daemon restart scans `planning` and `running` tasks. Expired or legacy lease-free tasks are requeued while their attempt budget remains.
- After three abandoned attempts, the task becomes `failed` with a persisted error instead of retrying forever.
- Completed, failed, permission-waiting, cancelled, and paused tasks release their lease.
- Emergency stop pauses active tasks, clears their leases, and prevents the interrupted worker from continuing to update those tasks.

The default lease duration is five minutes. It is longer than the planner's configured inference timeout and normal built-in tool timeouts; it is renewed at task checkpoints. Crash recovery is bounded by the stored attempt count and does not mark a task complete.

## Scope

This protects task claiming and task lifecycle across daemon restarts or multiple worker instances sharing the same SQLite database. Scheduled routines still rely on AYAT's single persistent daemon worker; multi-instance schedule locking and distributed scheduling are a separate future step.
