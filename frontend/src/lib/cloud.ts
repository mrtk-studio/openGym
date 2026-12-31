/**
 * The hosted web app (docs/CLOUD.md): sign-in is an e-mail and a password, made by the owner.
 * The build says so too (VITE_CLOUD=1), so a server that cannot answer does not bring back the
 * passkey and guest buttons.
 */
export const cloudOn = (config: { cloud?: boolean } | null | undefined): boolean =>
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_CLOUD === '1' || config?.cloud === true
