'use client';
/** Tier 0 identity (§8): a random UUID in local storage. Not a fingerprint. */
export function getDeviceId(): string {
  let id = window.localStorage.getItem('sampai.device');
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem('sampai.device', id);
  }
  return id;
}
