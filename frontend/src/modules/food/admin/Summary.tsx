import { foodReportSchema, foodSummarySchema } from '@shared/contracts/food'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, Cards, rupees } from './parts'
import { totals } from './totals'

const fetchSummary = () => api('/summary', foodSummarySchema)

const fetchDashboard = async () => {
  const [summary, report] = await Promise.all([fetchSummary(), api('/report', foodReportSchema)])
  return { ...summary, sums: totals(report) }
}

export function DashboardPage() {
  return (
    <LoadState {...useLoad(fetchDashboard)}>
      {({ sums, ...data }) => (
        <Cards
          cards={[
            ['Gross revenue', rupees(data.revenuePaise)],
            ['Commission earned', rupees(data.commissionPaise)],
            ['Delivery fee', rupees(sums.deliveryPaise)],
            ['Platform fee', rupees(sums.platformFeePaise)],
            ['GST', rupees(sums.gstPaise + sums.platformFeeGstPaise)],
            ['Platform total', rupees(sums.platformPaise)],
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
