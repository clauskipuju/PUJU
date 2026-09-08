export function nextListFetchGeneration(current, append = false) {
  const value = Number(current) || 0;
  return append ? value : value + 1;
}

export function isStaleListFetch(startedGeneration, currentGeneration) {
  return startedGeneration !== currentGeneration;
}
