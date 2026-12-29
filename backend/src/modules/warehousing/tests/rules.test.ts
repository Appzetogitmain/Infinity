import { describe, expect, it } from 'vitest'
import { can, enquiryInputSchema, zoneInputSchema } from '@contracts/warehousing'
import { chooseWarehouse, isWeightRight, nearness, picksFrom, readCsv, readOrders, unitsTaken, type Free } from '../rules'

const free = (stockId: string, change: Partial<Free> = {}): Free => ({ stockId, batchId: `b-${stockId}`, warehouseId: 'w1', productId: 'p1', bin: 'A-01-1', expiresOn: null, free: 5, ...change })
const need = (quantity: number, productId = 'p1') => ({ lineId: `line-${productId}`, productId, quantity })

describe('which stock an order gets', () => {
  it('takes the earliest expiry first, then follows the bins', () => {
    const stock = [free('late', { expiresOn: '2028-01-01' }), free('none', { bin: 'A-01-0' }), free('soon', { expiresOn: '2027-02-01', free: 2 })]
    expect(picksFrom([need(9)], stock)?.map(({ stockId, quantity }) => [stockId, quantity])).toEqual([['soon', 2], ['late', 5], ['none', 2]])
    expect(picksFrom([need(13)], stock)).toBeUndefined()
  })
  it('never splits an order between warehouses, and prefers the first that has everything', () => {
    const stock = [free('a', { free: 3 }), free('b', { warehouseId: 'w2', free: 3 }), free('c', { warehouseId: 'w2', productId: 'p2' })]
    expect(chooseWarehouse([need(3)], stock, ['w1', 'w2'])?.warehouseId).toBe('w1')
    expect(chooseWarehouse([need(3), need(1, 'p2')], stock, ['w1', 'w2'])?.warehouseId).toBe('w2')
    expect(chooseWarehouse([need(6)], stock, ['w1', 'w2'])).toBeUndefined()
  })
  it('puts the nearest address first', () => {
    const at = (pincode: string, city: string, state = 'MP') => ({ pincode, city, state })
    const to = at('452001', 'Indore')
    expect([at('452001', 'Indore'), at('452010', 'Indore'), at('453331', 'indore'), at('462001', 'Bhopal'), at('110001', 'Delhi', 'Delhi')].map((from) => nearness(from, to))).toEqual([0, 1, 2, 3, 4])
  })
})

describe('space', () => {
  it('counts the fullest day, not the sum of contracts that follow each other', () => {
    const january = { units: 6, from: '2027-01-01', to: '2027-01-31' }
    const february = { units: 7, from: '2027-02-01', to: null }
    expect(unitsTaken([january, february], '2027-01-10', null)).toBe(7)
    expect(unitsTaken([january, { ...february, from: '2027-01-31' }], '2027-01-10', null)).toBe(13)
    expect(unitsTaken([january, february], '2027-01-10', '2027-01-20')).toBe(6)
    expect(unitsTaken([], '2027-01-10', null)).toBe(0)
  })
  it('lets no zone accept dangerous goods', () => {
    const zone = { code: 'A', name: 'Main', units: 10, goods: ['dangerous'], ratePaise: 100 }
    expect(zoneInputSchema.safeParse(zone).success).toBe(false)
    expect(enquiryInputSchema.safeParse({ zoneId: crypto.randomUUID(), goodsType: 'general', goods: 'Books', units: 1, startDay: '2027-01-02', endDay: '2027-01-01' }).success).toBe(false)
  })
})

describe('weight and roles', () => {
  it('asks for a check only when the weight cannot be right', () => {
    const items = [{ unitGrams: 1000, quantity: 5 }]
    expect([5000, 6400, 3900, 6600].map((grams) => isWeightRight(grams, items))).toEqual([true, true, false, false])
    expect(isWeightRight(1, [...items, { unitGrams: 0, quantity: 1 }])).toBe(true)
  })
  it('gives each role only its own work', () => {
    expect([can('picker', 'floor'), can('picker', 'dispatch'), can('picker', 'manage'), can('dispatch', 'dispatch'), can('dispatch', 'floor'), can('manager', 'manage')]).toEqual([true, false, false, true, false, true])
  })
})

describe('import', () => {
  const head = 'order_id,sku,quantity,name,phone,address,city,state,pincode'
  const row = (id: string, sku = 'TEA', quantity = '2', phone = '9000000001') => `${id},${sku},${quantity},Asha,${phone},"12, MG Road",Indore,MP,452001`
  it('reads quotes, empty lines and the line ends of Windows', () => {
    expect(readCsv('a,"b ""x"", c"\r\nd,e')).toEqual([['a', 'b "x", c'], ['d', 'e']])
  })
  it('names the row and the reason, and does not stop the other orders', () => {
    const { orders, errors } = readOrders('Shop', [head, row('1'), row('1', 'CUP'), row('2', 'NOPE'), '', row('3', 'TEA', 'two'), row('4', 'TEA', '1', '12'), row('5', 'tea')].join('\r\n'), new Set(['TEA', 'CUP']))
    expect(orders.map(({ input }) => [input.externalId, input.lines.length])).toEqual([['1', 2], ['5', 1]])
    expect(orders[0]!.input.shipTo.address).toBe('12, MG Road')
    expect(errors.map((one) => [one.row, one.orderId])).toEqual([[4, '2'], [6, '3'], [7, '4']])
  })
  it('says which columns are missing', () => {
    expect(readOrders('Shop', 'order_id,sku\n1,TEA', new Set(['TEA'])).errors[0]!.problem).toContain('quantity')
  })
})
