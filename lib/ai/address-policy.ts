import "server-only";
import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { isIPv6 } from "node:net";
import ipaddr from "ipaddr.js";
import { env } from "@/lib/env";

/** Decides which machines a provider call may reach. Tests pass their own; production only ever uses the one below. */
export type AddressPolicy = {
  /** The operator released this exact target for private networks and plain http. Host without brackets. */
  isReleased(host: string, port: number): boolean;
  permits(address: string, released: boolean): boolean;
  resolve(host: string): Promise<LookupAddress[]>;
};

/** Metadata services that do not sit in a range which is blocked anyway. */
const METADATA = new Set(["fd00:ec2::254", "fd20:ce::254", "168.63.129.16"]);
const GLOBAL_IPV6 = ipaddr.parseCIDR("2000::/3");

export function permitsAddress(address: string, released: boolean): boolean {
  if (!ipaddr.isValid(address)) return false;
  const ip = ipaddr.process(address); // unwraps ::ffff:127.0.0.1
  if (METADATA.has(ip.toString())) return false;
  const range = ip.range();
  if (range === "private" || range === "uniqueLocal") return released;
  // Everything else with a name is special: loopback, link-local, CGNAT, NAT64, 6to4, multicast, documentation ...
  return range === "unicast" && (ip.kind() === "ipv4" || ip.match(GLOBAL_IPV6));
}

/** Entries look like "host" (any port), "host:port" or "[fd00::1]:port". */
export function addressPolicy(releasedHosts: string[]): AddressPolicy {
  const entries = new Set(releasedHosts);
  return {
    isReleased(host, port) {
      const name = isIPv6(host) ? `[${host}]` : host;
      return entries.has(host) || entries.has(name) || entries.has(`${name}:${port}`);
    },
    permits: permitsAddress,
    resolve: (host) => lookup(host, { all: true }),
  };
}

export const productionPolicy = () => addressPolicy(env().aiAllowedPrivateHosts);
