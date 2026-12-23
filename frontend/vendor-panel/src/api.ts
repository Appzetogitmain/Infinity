import { createApiClient } from '@shared/contracts/http'

export const api = createApiClient(import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1')
