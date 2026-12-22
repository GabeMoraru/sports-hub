/* Google's own counts of what the project uses, from the Cloud Monitoring API. Reading costs $0.50 per million series
   after the first million a month; every query here returns one series. */
import {GoogleAuth} from 'google-auth-library';
import {SECOND} from '../server.ts';
import type {UsagePoint} from './estimate.ts';

export interface UsageQuery {
  filter: string;
  from: number;
  to: number;
  /** one point for each stretch of this many milliseconds, counted back from `to` */
  every: number;
}
export interface MonitoringApi {
  /** no points: nothing was used. Rejects when the count could not be read. */
  read(query: UsageQuery): Promise<UsagePoint[]>;
}

interface TimeSeriesAnswer {
  timeSeries?: {points?: {interval: {endTime: string}; value: {int64Value?: string; doubleValue?: number}}[]}[];
  executionErrors?: {message?: string}[];
}

export function googleMonitoring(projectId: string): MonitoringApi {
  const auth = new GoogleAuth({scopes: ['https://www.googleapis.com/auth/monitoring.read']});
  return {
    async read({filter, from, to, every}) {
      const query = new URLSearchParams({
        filter,
        'interval.startTime': new Date(from).toISOString(),
        'interval.endTime': new Date(to).toISOString(),
        'aggregation.alignmentPeriod': every / SECOND + 's',
        'aggregation.perSeriesAligner': 'ALIGN_SUM',
        'aggregation.crossSeriesReducer': 'REDUCE_SUM',
        fields: 'timeSeries.points(interval.endTime,value),executionErrors',
        prettyPrint: 'false',
      });
      const url = `https://monitoring.googleapis.com/v3/projects/${projectId}/timeSeries?${query}`;
      const {data} = await auth.request<TimeSeriesAnswer>({url, timeout: 10 * SECOND});
      if (data.executionErrors?.length) throw new Error('Cloud Monitoring: ' + data.executionErrors[0].message);
      return (data.timeSeries ?? []).flatMap(({points = []}) =>
        points.map(({interval, value}) => ({
          at: Date.parse(interval.endTime),
          amount: Number(value.int64Value ?? value.doubleValue),
        })),
      );
    },
  };
}
