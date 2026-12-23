import { createApiClient } from '@shared/contracts/http'

// TEST BRANCH, NEVER MERGE: uses the backend on a developer's PC through USB. Run:
// adb reverse tcp:5000 tcp:5000
export const api = createApiClient('http://localhost:5000/api/v1')
