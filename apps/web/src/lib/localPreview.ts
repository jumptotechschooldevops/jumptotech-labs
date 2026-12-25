// These two local OIDC fixtures serve different APIs. Never forward session
// data between them. Each destination authenticates its own browser session.
export function previewLink(hash: string, origin = location.origin) {
  if (import.meta.env.DEV) {
    if (origin === 'http://127.0.0.1:45871' && hash === '#/assignments')
      return 'http://127.0.0.1:45911/' + hash;
    if (origin === 'http://127.0.0.1:45911' && hash === '#/tracks/terraform/certification')
      return 'http://127.0.0.1:45871/' + hash;
  }
  return hash;
}
