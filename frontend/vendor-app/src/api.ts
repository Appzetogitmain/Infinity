import { createApiClient } from '@shared/contracts/http'

// On a phone or emulator, first run: adb reverse tcp:5000 tcp:5000
// Milestone 1 adds separate staging and production addresses.
export const api = createApiClient('http://localhost:5000/api/v1')
