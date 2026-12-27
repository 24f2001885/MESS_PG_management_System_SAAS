export interface HealthData {
  status: 'ok';
  database: 'ok';
  cache: 'ok';
}

export interface ApiSuccess<T> {
  data: T;
  meta: Record<string, unknown>;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details: unknown[];
  request_id: string;
}

export interface ApiError {
  error: ApiErrorBody;
}

export type HealthResponse = ApiSuccess<HealthData>;
