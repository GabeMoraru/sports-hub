/* One poller at a time: a lease in the Realtime Database that a run renews while it works. A crashed run's lease runs
   out by itself. */
import {SECOND, type Server} from '../server.ts';

/** longer than a slow round of reads, shorter than anyone would wait after a crash */
const LEASE_MS = 25 * SECOND;
const PATH = 'server/pollerLease';
interface Lease {
  holder: string;
  until: number;
}

/** takes or renews the lease; false while another run holds it */
export async function holdLease(server: Server, holder: string): Promise<boolean> {
  const {committed} = await server.realtime.ref(PATH).transaction((lease: Lease | null) => {
    const now = server.now();
    if (lease && lease.holder !== holder && lease.until > now) return undefined;
    return {holder, until: now + LEASE_MS};
  });
  return committed;
}

export async function releaseLease(server: Server, holder: string): Promise<void> {
  await server.realtime.ref(PATH).transaction((lease: Lease | null) => (lease?.holder === holder ? null : lease));
}
