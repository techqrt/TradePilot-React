// Several sections of one page need the same data at the same moment. They share one request while it is on its way; nothing is
// kept after it answers, so the next read is always fresh.
const inFlight = new Map();

export function shared(key, load) {
  if (!inFlight.has(key)) {
    const request = load().finally(() => { if (inFlight.get(key) === request) inFlight.delete(key); });
    inFlight.set(key, request);
  }
  return inFlight.get(key);
}

// After a change, a request that was already on its way may carry the old data: do not hand it out again.
export const forgetShared = () => inFlight.clear();
