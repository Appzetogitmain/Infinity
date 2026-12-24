import type { OwnedRestaurantDto } from '@shared/contracts/food'
import type { ZoneDto } from '@shared/contracts/food/zones'
import { ConfirmWindow, ReasonWindow } from './documentParts'
import { DetailsWindow } from './RestaurantDetails'
import { zoneOf, type useRestaurants } from './restaurantParts'

/** The window that `ask` opened. */
export function RestaurantWindows({ page, restaurants, zones, onEdit }: {
  page: ReturnType<typeof useRestaurants>
  restaurants: OwnedRestaurantDto[]
  zones: ZoneDto[]
  onEdit?: (restaurant: OwnedRestaurantDto) => void
}) {
  const { asked, ask, close, action, decide, remove } = page
  const restaurant = restaurants.find((r) => r.id === asked?.id)
  if (!asked || !restaurant) return null
  const { id, name } = restaurant
  const shared = { busy: action.busy, error: action.error, onClose: close }
  const closeAfter = async (change: Promise<boolean>) => {
    if (await change) close()
  }

  if (asked.what === 'view') {
    return (
      <DetailsWindow
        restaurant={restaurant}
        zoneName={zoneOf(zones, restaurant)?.name}
        onClose={close}
        onApprove={() => ask('approve', id)}
        onReject={() => ask('reject', id)}
        onEdit={onEdit && (() => onEdit(restaurant))}
      />
    )
  }
  if (asked.what === 'reject') {
    return (
      <ReasonWindow
        key="reject"
        {...shared}
        title="Reject Restaurant Request"
        note={`${name}: the owner reads this reason, can correct the form and send it again.`}
        placeholder="Enter the reason for the rejection"
        submit="Reject"
        onSubmit={(reason) => void closeAfter(decide(id, { decision: 'reject', reason }))}
      />
    )
  }
  if (asked.what === 'ban') {
    return (
      <ReasonWindow
        key="ban"
        {...shared}
        title="Ban Restaurant"
        note={`${name} loses its approval and gets no new orders. Orders that are already placed go on. The owner can correct the form and ask again.`}
        placeholder="Why is this restaurant being banned? The owner will see this"
        submit="Ban Restaurant"
        onSubmit={(reason) => void closeAfter(decide(id, { decision: 'reject', reason }))}
      />
    )
  }
  if (asked.what === 'delete') {
    return (
      <ConfirmWindow
        {...shared}
        title="Delete restaurant?"
        note={`${name} is removed with its menu, coupons and documents. This cannot be undone. A restaurant that has orders or payments cannot be deleted: ban it or switch it off instead.`}
        submit="Delete restaurant"
        onSubmit={() => void closeAfter(remove(id))}
      />
    )
  }
  const isBack = asked.what === 'restore'
  return (
    <ConfirmWindow
      {...shared}
      title={isBack ? 'Unban Restaurant' : 'Approve Restaurant Request'}
      note={
        isBack
          ? `${name} is approved again and can receive orders.`
          : `${name} is approved: customers see it and it can receive orders. Check its documents and set its commission first.`
      }
      submit={isBack ? 'Unban Restaurant' : 'Approve'}
      onSubmit={() => void closeAfter(decide(id, { decision: 'approve' }))}
    />
  )
}
