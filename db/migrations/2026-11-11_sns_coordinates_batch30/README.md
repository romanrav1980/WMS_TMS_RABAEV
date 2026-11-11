# SNS coordinate batch 30

Orders: 11. Evidence kind: `magnit_yagunovo_inferred`. Coordinates: 55.2425453, 86.0362003.

Evidence: https://www.openstreetmap.org/way/504461318

Inference: ALTLOG identifies GLN as Magnit RC Kemerovo, Yagunovo, Novaya 3; AO Tander identifies RC Kemerovo 300 m east of Yagunovo; Magnit job and 2022 university paper independently identify Magnit RC at Promyshlennovskaya highway 3. Point is inside OSM warehouse with that address. OSM separately maps Novaya 3 as post office (way 549590672), so the two street addresses must not be treated as the same building. Their common RC identity is an inference, not directly proven, and must be verified against recipient. Ozon reports a different facility at highway 14 km building 2.

Precision: building point; GLN-to-building inferred; receiving gate not verified

See snapshot.json for the complete source record, alternative locations, individual ST-to-address mapping, current trip assignments, and source hashes. Re-run the checker in read-only mode before applying. Apply only with a coordinated pause of assignment writes; use the guarded checker. SQL files include preflight, apply, rollback and verify. Do not run rollback on live data without a separate decision.
