// Same-network check. Two browsers normally find each other with help from STUN (which
// reveals public addresses) and TURN (which relays traffic). We use neither, and strip
// anything that isn't a local address from both sides of the handshake, so the only
// routes left to try are inside the network the banker's browser is on.

/** Private, link-local and unique-local ranges, plus the .local names browsers use to hide them. */
export function isLocalAddress(address: string): boolean {
  const a = address.toLowerCase();
  if (/^[a-z0-9-]+\.local$/.test(a)) return true;
  const v4 = a.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [x, y, ...rest] = v4.slice(1).map(Number);
    if ([x, y, ...rest].some((n) => n > 255)) return false;
    return x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 169 && y === 254);
  }
  // fc00::/7 and fe80::/10. Every other IPv6 address, including mapped IPv4, counts as public.
  return /^f[cd][0-9a-f]{2}:[0-9a-f:]+$/.test(a) || /^fe[89ab][0-9a-f]:[0-9a-f:]+$/.test(a);
}

/** Keeps only direct, local candidates in a session description. */
export function keepLocalCandidates(sdp: string): { sdp: string; count: number } {
  let count = 0;
  const lines = sdp.split(/\r?\n/).filter((line) => {
    if (!line.startsWith("a=candidate:")) return true;
    // a=candidate:<foundation> <component> <transport> <priority> <address> <port> typ <type> ...
    const parts = line.split(" ");
    const keep = parts[6] === "typ" && parts[7] === "host" && isLocalAddress(parts[4] ?? "");
    if (keep) count += 1;
    return keep;
  });
  // The default address lines can repeat a public address, and nothing needs them.
  const cleaned = lines.map((line) =>
    line.startsWith("c=IN ") ? "c=IN IP4 0.0.0.0" : line.startsWith("m=application ") ? line.replace(/^m=application \d+/, "m=application 9") : line
  );
  return { sdp: cleaned.join("\r\n"), count };
}
