import { foodSummarySchema } from '@shared/contracts/food'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, Cards, rupees } from './parts'

const fetchSummary = () => api('/summary', foodSummarySchema)

export function DashboardPage() {
  return (
    <LoadState {...useLoad(fetchSummary)}>
      {(data) => (
        <Cards
          cards={[
            ['Gross revenue', rupees(data.revenuePaise)],
            ['Commission earned', rupees(data.commissionPaise)],
            ['Delivery fee', undefined],
            ['Platform fee', undefined],
            ['GST', undefined],
            ['Platform total', undefined],
            ['All orders', data.orders],
            ['Pending orders', data.live],
            ['Completed orders', data.delivered],
            ['Total restaurants', data.restaurants],
            ['Restaurant requests', data.restaurantRequests],
            ['Total delivery partners', data.drivers],
            ['Partner requests', data.driverRequests],
            ['Total foods', data.items],
            ['Total add-ons', data.addons],
            ['Total customers', data.customers],
          ]}
        />
      )}
    </LoadState>
  )
}

export function OrdersOverviewPage() {
  return (
    <LoadState {...useLoad(fetchSummary)}>
      {(data) => (
        <Cards
          cards={[
            ['Total orders', data.orders],
            ['Pending', data.live],
            ['Delivered', data.delivered],
            ['Cancelled', data.cancelled],
          ]}
        />
      )}
    </LoadState>
  )
}
