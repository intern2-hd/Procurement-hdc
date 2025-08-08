export function fetchIfEmpty<T>(
  data: T[],
  fetcher: () => Promise<T[]>
): Promise<T[]> {
  return data.length === 0 ? fetcher() : Promise.resolve(data);
}
