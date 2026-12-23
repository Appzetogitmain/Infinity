import { createApiClient } from '@shared/contracts/http'

// The live server. To use a backend on your own PC, change this to
// http://localhost:5000/api/v1 and run: adb reverse tcp:5000 tcp:5000
export const api = createApiClient('https://infinitysuperaap.com/api/v1')
