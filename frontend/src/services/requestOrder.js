// Apply only the newest request, including when a live event supersedes a request.
export function createRequestOrder() {
  let revision = 0, pending = false;
  return {
    begin() {
      const ticket = ++revision;
      pending = true;
      return {
        current: () => ticket === revision,
        finish: () => { if (ticket === revision) pending = false; },
      };
    },
    invalidate() {
      const wasPending = pending;
      revision++;
      pending = false;
      return wasPending;
    },
  };
}
