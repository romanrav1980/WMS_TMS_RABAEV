export type Rotation = { driver_id: number; start_date: string; work_days: number; rest_days: number; rotation_version: number };

export function rotationForDay(rotations: Rotation[], driver: number, day: string): Rotation | undefined {
  return rotations.filter(item => item.driver_id === driver && item.start_date.slice(0, 10) <= day)
    .sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
}

export function rotationOnDay(rotations: Rotation[], driver: number, day: string): "work" | "rest" | "unknown" {
  const row = rotationForDay(rotations, driver, day);
  if (!row) return "unknown";
  const elapsed = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${row.start_date.slice(0, 10)}T00:00:00Z`)) / 86400000;
  return elapsed % (row.work_days + row.rest_days) < row.work_days ? "work" : "rest";
}
