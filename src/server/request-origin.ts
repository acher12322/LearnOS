// Next.js canonicalizes loopback addresses to localhost in Request.url.
// Only reconstruct a loopback origin when the browser's actual Host agrees.
export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (url.hostname === "localhost" && host) {
    const suffix = url.port ? ":" + url.port : "";
    if (host === "127.0.0.1" + suffix || host === "[::1]" + suffix) {
      return url.protocol + "//" + host;
    }
  }
  return url.origin;
}
