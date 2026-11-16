export type Sleep = { start: number; end: number };
export const defaultSleep: Sleep = { start: 1320, end: 300 };

// The dated mode covers its own calendar day; the previous night's tail may extend it.
export function sleepIntervals(previous: Sleep = defaultSleep, current: Sleep = defaultSleep): [number, number][] {
  const parts: [number, number][] = [];
  if (previous.start > previous.end && previous.end > 0) parts.push([0, previous.end]);
  if (current.start > current.end && current.end > 0) parts.push([0, current.end]);
  parts.push([current.start, current.start < current.end ? current.end : 1440]);
  return parts.filter(([a, b]) => a < b).sort((a, b) => a[0] - b[0]).reduce<[number, number][]>((merged, part) => {
    const last = merged[merged.length - 1];
    if (last && part[0] <= last[1]) last[1] = Math.max(last[1], part[1]);
    else merged.push([...part]);
    return merged;
  }, []);
}

export function adjacentDate(day: string, offset: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
