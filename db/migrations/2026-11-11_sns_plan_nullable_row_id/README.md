# SNS: nullable legacy row IDs in plan check

One predicate changes from r.ID to r.PALLET_UID in the existing LEFT JOIN. PALLET_UID is the join key, so a matched row with nullable ID and positive declared weight is recognised; unmatched, null and nonpositive weights remain blocked. No order, assignment, weight or GPS is updated. Apply only after verifying the saved live package and during the coordinated pause. Rollback restores the exact saved package only after a guarded current-source comparison.
