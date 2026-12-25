# Storage and rollback

The existing migration runner applies 011_certification.sql after 010 on preview startup. The new certification_progress table keys a JSONB state object and update timestamp by internal user UUID and course version. Account deletion cascades. No existing progress is rewritten.

The API locks the caller's row in a transaction, checks revision and saves changes atomically. State includes completion, check history, bookmarks, interview records, activity, practice counts and attempts with answers and results. Every read or command checks the active deadline. A 15-second sweep locks up to 100 due rows and skips busy ones. Scores use the deadline even when processing is delayed.

Disable the opt-in and restart to roll back preview access. Leave the additive table intact. For older binaries follow the [recovery runbook](../runbooks/disaster-recovery.md) and migration ledger before permitting a newer schema. Do not bypass incompatible migrations. The local launcher creates a fresh database each run.

Before scale testing, bound history growth, separate attempts from the aggregate, define student text retention and test concurrent load. Keep immutable course versions available for prior attempts.
