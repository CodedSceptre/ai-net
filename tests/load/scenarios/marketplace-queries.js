import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const responseTime = new Trend('marketplace_query_response_time');
const errorRate = new Rate('marketplace_query_error_rate');
const baseUrl = __ENV.BASE_URL || 'http://localhost:3000';

// Realistic capability tags to simulate varied marketplace queries
const CAPABILITY_TAGS = [
  'text-generation',
  'summarisation',
  'code-review',
  'data-analysis',
  'translation',
  'image-captioning',
  'risk-assessment',
  'report-writing',
];

export const options = {
  scenarios: {
    marketplace_queries: {
      executor: 'constant-vus',
      vus: 500,
      duration: '60s',
    },
  },
  thresholds: {
    marketplace_query_response_time: ['p(95)<300'],
    marketplace_query_error_rate: ['rate<0.001'],
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.001'],
  },
};

export default function () {
  const tag = CAPABILITY_TAGS[__VU % CAPABILITY_TAGS.length];
  const page = (__ITER % 5) + 1;

  // Simulate varied marketplace query patterns
  const queries = [
    `/api/agents?page=${page}&limit=20`,
    `/api/agents?capability=${encodeURIComponent(tag)}&page=1&limit=20`,
    `/api/agents?sort=price_asc&page=${page}&limit=20`,
    `/api/agents?sort=reputation_desc&page=1&limit=10`,
  ];

  const url = `${baseUrl}${queries[__ITER % queries.length]}`;
  const response = http.get(url, {
    headers: { Accept: 'application/json' },
  });

  responseTime.add(response.timings.duration);

  const ok = check(response, {
    'marketplace query returns 200': (r) => r.status === 200,
    'response is valid JSON': (r) => {
      try {
        JSON.parse(r.body);
        return true;
      } catch {
        return false;
      }
    },
  });

  errorRate.add(!ok);
  sleep(0.05);
}
