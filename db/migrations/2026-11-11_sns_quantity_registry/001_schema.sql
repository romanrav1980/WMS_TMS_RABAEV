-- Additive provenance registry; no existing order values are changed.
create table RRL_SNS_QUANTITY_ORIGIN (
  ST_ID number not null primary key,
  ST_NUMBER varchar2(100) not null,
  PALLET_UID varchar2(50) not null,
  BOXES_ORIGIN varchar2(40) not null,
  WEIGHT_ORIGIN varchar2(40) not null,
  VOLUME_ORIGIN varchar2(40) not null,
  SNAP_QUANTITY number,
  SNAP_WEIGHT number,
  SNAP_TARESIZE number,
  SNAP_PACK_COUNT number,
  SNAP_EI varchar2(40),
  SOURCE_NOTE_SHA256 varchar2(64) not null,
  SOURCE_MIGRATION varchar2(100) not null,
  constraint RRL_SNS_QORIGIN_ST_UK unique(ST_NUMBER),
  constraint RRL_SNS_QORIGIN_PUID_UK unique(PALLET_UID)
);
