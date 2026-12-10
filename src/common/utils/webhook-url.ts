import { LookupAddress, LookupOptions } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { Agent as HttpAgent } from 'node:http';
import { Agent as HttpsAgent } from 'node:https';
import { BlockList, isIP, isIPv4, isIPv6, LookupFunction } from 'node:net';

import { AppValidationError } from '~/common/errors';

/**
 * Largest webhook response body the server will buffer. Only the status and headers of a webhook response are read
 */
export const WEBHOOK_MAX_RESPONSE_BYTES = 64 * 1024;

/**
 * Address ranges a webhook must never resolve to. Covers loopback, private, link-local (incl. cloud metadata
 *   endpoints such as 169.254.169.254), unspecified, CGNAT, multicast and other reserved/non-routable ranges
 *
 * @note these IP literals are the blocklist itself, not hardcoded endpoints, hence the NOSONAR markers (S1313)
 */
const blockedAddresses = new BlockList();

(
  [
    ['0.0.0.0', 8], // "this" network / unspecified
    ['10.0.0.0', 8], // NOSONAR - RFC1918 private
    ['100.64.0.0', 10], // NOSONAR - CGNAT
    ['127.0.0.0', 8], // loopback
    ['169.254.0.0', 16], // NOSONAR - link-local / cloud metadata
    ['172.16.0.0', 12], // NOSONAR - RFC1918 private
    ['192.0.0.0', 24], // NOSONAR - IETF protocol assignments
    ['192.168.0.0', 16], // NOSONAR - RFC1918 private
    ['198.18.0.0', 15], // NOSONAR - benchmarking
    ['224.0.0.0', 4], // NOSONAR - multicast
    ['240.0.0.0', 4], // NOSONAR - reserved, incl. broadcast
  ] as const
).forEach(([network, prefix]) => blockedAddresses.addSubnet(network, prefix, 'ipv4'));

(
  [
    ['::', 128], // unspecified
    ['::1', 128], // loopback
    ['64:ff9b:1::', 48], // NOSONAR - local-use NAT64 (RFC 8215), only reaches internal networks
    ['fc00::', 7], // NOSONAR - unique local (private)
    ['fe80::', 10], // NOSONAR - link-local
    ['fec0::', 10], // NOSONAR - site-local (deprecated, still routed internally by some networks)
    ['ff00::', 8], // NOSONAR - multicast
  ] as const
).forEach(([network, prefix]) => blockedAddresses.addSubnet(network, prefix, 'ipv6'));

/**
 * Parse an IPv6 address into its eight 16-bit groups, or return undefined if it is not a valid IPv6 address
 */
const toIpv6Groups = (address: string): number[] | undefined => {
  // drop any zone index (e.g. `fe80::1%eth0`)
  let text = address.split('%')[0];

  if (!isIPv6(text)) {
    return undefined;
  }

  // rewrite a trailing dotted IPv4 (e.g. `::ffff:1.2.3.4`) as two hex groups. `isIPv6` has already validated it
  const tailStart = text.lastIndexOf(':') + 1;
  const lastGroup = text.slice(tailStart);
  if (lastGroup.includes('.')) {
    const [a, b, c, d] = lastGroup.split('.').map(Number);
    text = `${text.slice(0, tailStart)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(
      16
    )}`;
  }

  const toGroups = (part: string): number[] =>
    part ? part.split(':').map(group => Number.parseInt(group, 16)) : [];

  const [head, tail] = text.split('::');
  const headGroups = toGroups(head);

  if (tail === undefined) {
    return headGroups;
  }

  const tailGroups = toGroups(tail);
  const zeros = new Array<number>(8 - headGroups.length - tailGroups.length).fill(0);

  return [...headGroups, ...zeros, ...tailGroups];
};

/**
 * Extract the IPv4 address embedded in an IPv6 address that carries one, so it can be checked against the IPv4
 *   blocklist. Covers:
 *
 * - IPv4-compatible (`::a.b.c.d`) and IPv4-mapped (`::ffff:a.b.c.d`)
 * - IPv4-translated (`::ffff:0:a.b.c.d`)
 * - NAT64 well-known prefix (`64:ff9b::a.b.c.d`), which a NAT64 gateway translates to the IPv4 address
 * - 6to4 (`2002:aabb:ccdd::/48`), whose relay forwards to the IPv4 address in the second and third groups
 */
const toEmbeddedIpv4 = (address: string): string | undefined => {
  const groups = toIpv6Groups(address);

  if (!groups) {
    return undefined;
  }

  const allZero = (from: number, to: number): boolean =>
    groups.slice(from, to).every(group => group === 0);
  const toIpv4 = (high: number, low: number): string =>
    [high >>> 8, high & 0xff, low >>> 8, low & 0xff].join('.');

  const [first, second, third] = groups;
  const [fifth, sixth, seventh, eighth] = groups.slice(4);

  const isCompatibleOrMapped = allZero(0, 5) && (sixth === 0 || sixth === 0xffff);
  const isTranslated = allZero(0, 4) && fifth === 0xffff && sixth === 0;
  const isNat64 = first === 0x64 && second === 0xff9b && allZero(2, 6);

  if (isCompatibleOrMapped || isTranslated || isNat64) {
    return toIpv4(seventh, eighth);
  }

  if (first === 0x2002) {
    return toIpv4(second, third);
  }

  return undefined;
};

/**
 * Returns true if the IP address is in a range that webhooks are not allowed to target
 */
export const isBlockedAddress = (address: string): boolean => {
  if (isIPv4(address)) {
    return blockedAddresses.check(address, 'ipv4');
  }

  const embeddedIpv4 = toEmbeddedIpv4(address);

  if (embeddedIpv4) {
    return blockedAddresses.check(embeddedIpv4, 'ipv4');
  }

  return blockedAddresses.check(address, 'ipv6');
};

/**
 * Resolve a webhook hostname, rejecting it if any of its addresses are in a blocked range
 *
 * @throws AppValidationError if the hostname resolves to a disallowed address or to nothing
 */
const resolveAllowedAddresses = async (
  hostname: string,
  options: LookupOptions,
  allowPrivateAddresses: boolean
): Promise<LookupAddress[]> => {
  const addresses = await lookup(hostname, {
    family: options.family,
    hints: options.hints,
    all: true,
    verbatim: true,
  });

  if (!addresses.length) {
    throw new AppValidationError(`webhook URL host "${hostname}" did not resolve`);
  }

  if (!allowPrivateAddresses) {
    const blocked = addresses.find(({ address }) => isBlockedAddress(address));

    if (blocked) {
      throw new AppValidationError(
        `webhook URL host "${hostname}" resolves to a disallowed address (${blocked.address})`
      );
    }
  }

  return addresses;
};

/**
 * Create a socket `lookup` function that only hands validated addresses to the connection. Validating the address
 *   that is actually connected to (instead of a separate lookup beforehand) prevents DNS rebinding
 *
 * @param allowPrivateAddresses - skip the address check (intended for local development only)
 */
export const createWebhookLookup =
  (allowPrivateAddresses: boolean): LookupFunction =>
  (hostname, options, callback) => {
    resolveAllowedAddresses(hostname, options, allowPrivateAddresses)
      .then(addresses => {
        if (options.all) {
          callback(null, addresses);
        } else {
          const [{ address, family }] = addresses;
          callback(null, address, family);
        }
      })
      .catch(err => callback(err, ''));
  };

/**
 * Create HTTP(S) agents for webhook requests whose connections are validated by {@link createWebhookLookup}
 *
 * @note the agents only affect address resolution, the Host header and TLS servername remain the URL's hostname
 */
export const createWebhookAgents = (
  allowPrivateAddresses = false
): { httpAgent: HttpAgent; httpsAgent: HttpsAgent } => {
  const lookupFn = createWebhookLookup(allowPrivateAddresses);

  return {
    httpAgent: new HttpAgent({ lookup: lookupFn }),
    httpsAgent: new HttpsAgent({ lookup: lookupFn }),
  };
};

/**
 * Ensure a webhook URL is safe for the server to call: it must be http(s), and if its host is an IP literal
 *   (for which no DNS lookup happens on connect) the address must not be loopback, private, link-local or
 *   otherwise internal. Hostnames are validated at connect time by the agents from {@link createWebhookAgents}
 *
 * @param allowPrivateAddresses - skip the address check (intended for local development only)
 *
 * @throws AppValidationError if the URL is not allowed
 */
export const assertWebhookUrlAllowed = (
  webhookUrl: string,
  allowPrivateAddresses = false
): void => {
  let url: URL;
  try {
    url = new URL(webhookUrl);
  } catch {
    throw new AppValidationError(`webhook URL "${webhookUrl}" is not a valid URL`);
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new AppValidationError(`webhook URL protocol "${url.protocol}" is not allowed`);
  }

  // IPv6 literals are bracketed in URL hostnames
  const hostname = url.hostname.replace(/^\[(.*)\]$/, '$1');

  if (!allowPrivateAddresses && isIP(hostname) && isBlockedAddress(hostname)) {
    throw new AppValidationError(`webhook URL host "${hostname}" is a disallowed address`);
  }
};

/**
 * Returns true if the error means a webhook URL or its resolved address is not allowed. The agents' `lookup` rejects
 *   on the socket, and axios 1.x wraps socket errors in an `AxiosError` that keeps the original error as its `cause`
 */
export const isWebhookUrlRefusal = (err: unknown): boolean =>
  err instanceof AppValidationError ||
  (err instanceof Error && (err as { cause?: unknown }).cause instanceof AppValidationError);
