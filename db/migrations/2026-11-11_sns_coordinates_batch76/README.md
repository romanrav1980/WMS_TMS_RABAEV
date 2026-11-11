# SNS batch 76: grouped runtime geodata import

610 distinct SNS orders, prepared read-only with 18 direct-address and 592 explicitly inferred or unclassified source matches. The 487 records without a structured quality class are inferred, not exact facility or gate. All original evidence, alternatives, locations, old/new coordinates and assignments are in snapshot.json. An additional 23 runtime coordinates were excluded because a unique matching geodata record was unavailable.

This batch supersedes batch75 and overlaps individually prepared batches 68?74. Do not apply overlapping batches twice. Require fresh preflight, source stability and a coordinated writer pause; enable evidence kinds `runtime_geodata_direct_address` and `runtime_geodata_inferred` with alternatives and source quality before one coordinated restart. Rollback must never be automatic on live data.
