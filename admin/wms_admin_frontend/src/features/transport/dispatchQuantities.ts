type LoadRow = { ST_NUMBER: string; PALLETS_COUNT: number; BOXES_COUNT?: number | null };

export function dispatchQuantities(rows: LoadRow[]): string {
  const tobacco = rows.filter(row => row.ST_NUMBER.startsWith("SNSD-TOB-"));
  const other = rows.filter(row => !row.ST_NUMBER.startsWith("SNSD-"));
  const parts: string[] = [];
  if (tobacco.length) parts.push(tobacco.some(row => row.BOXES_COUNT == null)
    ? "Короба: нет данных" : `Короба: ${tobacco.reduce((sum, row) => sum + (row.BOXES_COUNT || 0), 0)}`);
  if (other.length) parts.push(`Паллеты: ${other.reduce((sum, row) => sum + (row.PALLETS_COUNT || 0), 0)}`);
  return parts.join(" · ");
}

/** SNS storage units are not confirmed physical pallets; do not infer fleet capacity. */
export function clusterCapacityPallets(rows: LoadRow[]): number | null {
  if (rows.some(row => row.ST_NUMBER.startsWith("SNSD-"))) return null;
  return rows.reduce((sum, row) => sum + (row.PALLETS_COUNT || 0), 0);
}

export function taskPalletCount(task: {ST_COUNT: number; SNS_ST_COUNT?: number; PHYSICAL_PALLET_COUNT?: number}): number | null {
  if (task.SNS_ST_COUNT == null || task.PHYSICAL_PALLET_COUNT == null) return null;
  if (task.ST_COUNT > 0 && task.SNS_ST_COUNT === task.ST_COUNT) return null;
  return task.PHYSICAL_PALLET_COUNT;
}

export function taskPalletTotal(tasks: {ST_COUNT: number; SNS_ST_COUNT?: number; PHYSICAL_PALLET_COUNT?: number}[]): number | null {
  if (tasks.some(t => t.SNS_ST_COUNT == null || t.PHYSICAL_PALLET_COUNT == null)) return null;
  return tasks.reduce((sum, t) => sum + (t.PHYSICAL_PALLET_COUNT ?? 0), 0);
}
