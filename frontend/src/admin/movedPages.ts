/**
 * Captain pages that left the Food, Grocery and Taxi menus for Global > Captain Management. Links and bookmarks to the old
 * address open the new one. Key: "<module>/<slug>".
 */
export const movedPages: Record<string, string> = {
  'mobility/drivers': '/admin/captains',
  'mobility/drivers/requests': '/admin/captains/requests',
  'mobility/drivers/services': '/admin/captains',
  'mobility/drivers/active': '/admin/captains',
  'mobility/drivers/ratings': '/admin/captains/performance',
  'mobility/drivers/documents': '/admin/captains/documents',
  'mobility/live/fleet': '/admin/captains/live-map',
  'mobility/finance/withdrawals': '/admin/captains/settlements',
  'mobility/finance/negative-balance': '/admin/captains/cash-collection',
  'mobility/finance/settings': '/admin/captains/cash-collection',
  'food/delivery-partners': '/admin/captains',
  'food/delivery-partners/join-request': '/admin/captains/requests',
  'food/delivery-partners/documents': '/admin/captains/documents',
  'food/zone-setup/delivery-boy-view': '/admin/captains/live-map',
  'food/delivery-partners/assignments': '/admin/captains/assignments',
  'food/delivery-partners/history': '/admin/captains/history',
  'food/delivery-partners/order-help': '/admin/captains/order-help',
  'food/delivery-partners/performance': '/admin/captains/performance',
  'food/cash-limit-settlement': '/admin/captains/cash-collection',
  'food/delivery-withdrawal': '/admin/captains/settlements',
  'grocery/delivery-partners': '/admin/captains',
  'grocery/delivery-partners/join-request': '/admin/captains/requests',
  'grocery/delivery-cash-limit': '/admin/captains/cash-collection',
  'grocery/cash-limit-settlement': '/admin/captains/cash-collection',
  'grocery/delivery-partners/reviews': '/admin/captains/performance',
  'grocery/delivery-partners/earnings': '/admin/captains/performance',
  'grocery/delivery-withdrawal': '/admin/captains/settlements',
}
