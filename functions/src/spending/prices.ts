/* What the project's use costs, and which Cloud Monitoring metric counts it: the one place for both. Google's lists for
   us-central1, December 2026 (cloud.google.com/run/pricing, firebase.google.com/pricing, cloud.google.com/stackdriver/pricing);
   metrics: docs.cloud.google.com/monitoring/api/metrics_gcp, which gives how late a count can show: Cloud Run 3 minutes,
   Firestore 5, and nothing for logs, Hosting and the Realtime Database. */

export interface Price {
  name: string;
  /** the filter of a Cloud Monitoring query: one metric */
  filter: string;
  dollarsPerUnit: number;
  freePerDay?: number;
  freePerMonth?: number;
  /** more than a hundred friends could cause in an hour, for use that costs more than its count shows */
  mostPerHour?: number;
}

const GB = 1e9;
const GIB = 2 ** 30;
const cloudRun = (metric: string) =>
  `metric.type="run.googleapis.com/${metric}" AND resource.type="cloud_run_revision"`;
const metric = (type: string) => `metric.type="${type}"`;

export const PRICES: readonly Price[] = [
  {
    name: 'function calls',
    filter: cloudRun('request_count'),
    dollarsPerUnit: 0.4 / 1e6,
    freePerMonth: 2e6,
  },
  {
    name: 'function CPU',
    filter: cloudRun('container/cpu/allocation_time'),
    dollarsPerUnit: 0.000024,
    freePerMonth: 180_000,
  },
  {
    name: 'function memory',
    filter: cloudRun('container/memory/allocation_time'),
    dollarsPerUnit: 0.0000025,
    freePerMonth: 360_000,
  },
  // not logging.googleapis.com/billing/bytes_ingested, which reports in hourly batches
  {
    name: 'logs',
    filter: metric('logging.googleapis.com/byte_count'),
    dollarsPerUnit: 0.5 / GIB,
    freePerMonth: 50 * GIB,
  },
  {
    name: 'Hosting downloads',
    filter: metric('firebasehosting.googleapis.com/network/sent_bytes_count'),
    dollarsPerUnit: 0.15 / GB,
    freePerDay: 0.36 * GB,
  },
  {
    name: 'Realtime Database downloads',
    filter: metric('firebasedatabase.googleapis.com/network/sent_bytes_count'),
    dollarsPerUnit: 1 / GB,
    freePerDay: 0.36 * GB,
  },
  // Google counts no bytes for Firestore, and a big document costs far more to send ($0.12 a GB) than to read
  {
    name: 'Firestore reads',
    filter: metric('firestore.googleapis.com/document/read_ops_count'),
    dollarsPerUnit: 0.03 / 1e5,
    freePerDay: 50_000,
    mostPerHour: 300_000,
  },
  {
    name: 'Firestore writes',
    filter: metric('firestore.googleapis.com/document/write_ops_count'),
    dollarsPerUnit: 0.09 / 1e5,
    freePerDay: 20_000,
  },
];
