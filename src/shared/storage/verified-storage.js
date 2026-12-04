export function writeVerifiedCollection(key, records) {
  const serialized = JSON.stringify(records);
  try { window.localStorage.setItem(key, serialized); }
  catch (error) {
    // A write may finish before its caller receives a failure. Query before retrying.
    try { if (window.localStorage.getItem(key) === serialized) return; }
    catch { /* Preserve the original failure when the outcome cannot be queried. */ }
    throw error;
  }
}
