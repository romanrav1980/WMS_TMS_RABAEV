# SUPERSEDED: do not apply batch 75

Use batch76 instead. Batch75 used an estimate evidence kind that the current API could interpret as direct. Its checker rejects --apply. The SQL snapshot is retained for audit; do not execute it directly.
