import { describe, expect, it, vi } from 'vitest'
import type { CategoryDto } from '@contracts/grocery'
import { BULK_ROWS, bulkProductsSchema, linesOf, paiseOf, readPasted, toBulkRow } from '@contracts/grocery/partner-extra'
import { checkRows, findCategory } from '../partner-extra.service'

// The checks read no database. The file they are in does, so the client is left out and nothing connects.
vi.mock('@/config/database', () => ({ db: {} }))

const id = (n: number) => `0198c0de-0000-7000-8000-${String(n).padStart(12, '0')}`
const category = (n: number, name: string, parent?: number): CategoryDto => ({
  id: id(n),
  parentId: parent ? id(parent) : null,
  name,
  image: '',
  isActive: true,
  sortOrder: 0,
})
const categories = [
  category(1, 'Dairy'),
  category(2, 'Milk', 1),
  category(3, 'Staples'),
  category(4, 'Other', 1),
  category(5, 'Other', 3),
  category(6, 'Bakery'),
  category(7, 'Bakery', 6),
]

describe('rupees as they are typed', () => {
  it('reads the digits into whole paise', () => {
    expect(paiseOf('120')).toBe(12_000)
    expect(paiseOf(' 120.5 ')).toBe(12_050)
    expect(paiseOf('120.05')).toBe(12_005)
    expect(paiseOf('0.99')).toBe(99)
    expect(paiseOf('₹58.50')).toBe(5_850)
    expect(paiseOf('Rs. 40')).toBe(4_000)
  })

  it('never makes a fraction of a paisa out of a price', () => {
    // 19.99 * 100 is 1998.9999999999998 when it is multiplied.
    expect(paiseOf('19.99')).toBe(1_999)
    expect(paiseOf('1.15')).toBe(115)
    expect(paiseOf('4.35')).toBe(435)
    expect(paiseOf('9999999.99')).toBe(999_999_999)
  })

  it('refuses what is not an amount', () => {
    for (const wrong of ['', 'ten', '1,200', '12.345', '-5', '12.', '.5', '1e3', '12 50', '12345678']) {
      expect(paiseOf(wrong), wrong).toBeUndefined()
    }
  })
})

describe('a pasted list', () => {
  it('reads one product on each line, with the MRP and the stock left out or not', () => {
    const [dal, butter, salt] = readPasted('Toor dal | Staples | 500 g | 85 | 95 | 20\nAmul butter|Dairy|100 g|58.50\nSalt | Staples | 1 kg | 28 | | 0')
    expect(dal).toEqual({
      line: 1,
      name: 'Toor dal',
      category: 'Staples',
      packs: [{ label: '500 g', pricePaise: 8_500, mrpPaise: 9_500, stock: 20 }],
      problem: '',
    })
    expect(butter?.packs).toEqual([{ label: '100 g', pricePaise: 5_850, mrpPaise: 0, stock: null }])
    expect(salt?.packs).toEqual([{ label: '1 kg', pricePaise: 2_800, mrpPaise: 0, stock: 0 }])
  })

  it('adds a line that starts with + to the product above it', () => {
    const products = readPasted('Toor dal | Staples | 500 g | 85\n+ 1 kg | 160 | 180 | 12\n\n+2 kg|310\nSalt | Staples | 1 kg | 28')
    expect(products.map(({ name, packs }) => [name, packs.length])).toEqual([['Toor dal', 3], ['Salt', 1]])
    expect(products[0]?.packs[1]).toEqual({ label: '1 kg', pricePaise: 16_000, mrpPaise: 18_000, stock: 12 })
    expect(toBulkRow(products[0]!)).toEqual({ name: 'Toor dal', category: 'Staples', packs: products[0]!.packs })
  })

  it('reads cells copied from a spreadsheet, and skips empty lines, notes and the column names', () => {
    const products = readPasted('name | category | pack size | price\r\n# my list\r\n\r\nRice\tStaples\t5 kg\t450\t500\t7\r\n+\t10 kg\t880')
    expect(products).toHaveLength(1)
    expect(products[0]).toMatchObject({ line: 4, name: 'Rice', problem: '' })
    expect(products[0]?.packs.map((pack) => pack.pricePaise)).toEqual([45_000, 88_000])
  })

  it('says in plain words what is wrong, with the line', () => {
    const problems = readPasted(
      ['+ 1 kg | 20', 'Rice | Staples', 'Dal | Staples | 1 kg | cheap', ' | Staples | 1 kg | 20', 'Oil | | 1 l | 150', 'Ghee | Dairy | 1 l | 600 | 6,50', 'Atta | Staples | 5 kg | 210 | | few', 'Tea | Staples | 250 g | 120', '+ 500 g | 2.345', 'Jam | Staples | 200 g | 90 | 99 | 4 | new'].join('\n')
    ).map(({ line, problem }) => [line, problem])
    expect(problems).toEqual([
      [1, 'A line that starts with + needs a product on a line above it.'],
      [2, 'Write it as: name | category | pack size | price | MRP | stock. The MRP and the stock can be left out.'],
      [3, '"cheap" is not a price. Write it like 120 or 120.50.'],
      [4, 'Enter the product name.'],
      [5, 'Enter the category.'],
      [6, '"6,50" is not an MRP. Write it like 120 or 120.50. Leave it empty when there is none.'],
      [7, '"few" is not a stock count. Write a whole number, or leave it empty when you do not count it.'],
      [8, 'Line 9: "2.345" is not a price. Write it like 120 or 120.50.'],
      [10, 'There are too many parts. Write it as: name | category | pack size | price | MRP | stock.'],
    ])
  })

  it('leaves what does not fit in one request for the next list', () => {
    const lines = Array.from({ length: BULK_ROWS + 2 }, (_, n) => `Soap ${n} | Dairy | 1 pc | 30`)
    const products = readPasted(['Broken line', ...lines].join('\n'))
    expect(products.filter(({ problem }) => problem === '')).toHaveLength(BULK_ROWS)
    expect(products.at(-1)?.problem).toBe('Only 200 products can be added at once. Add this one with your next list.')
  })

  it('gives back the lines of the products that were not added', () => {
    const text = '# list\nToor dal | Staples | 500 g | 85\n+ 1 kg | 160\n\nSalt | Staples | 1 kg | cheap\n+ 2 kg | 50\nRice | Staples | 5 kg | 450'
    const products = readPasted(text)
    expect(linesOf(text, products, ({ problem }) => problem !== '')).toBe('Salt | Staples | 1 kg | cheap\n+ 2 kg | 50')
    expect(linesOf(text, products, ({ name }) => name !== 'Salt')).toBe('Toor dal | Staples | 500 g | 85\n+ 1 kg | 160\nRice | Staples | 5 kg | 450')
    expect(linesOf(text, products, () => false)).toBe('')
  })

  it('takes at most 200 rows in one request', () => {
    const row = { name: 'Soap', category: 'Dairy', packs: [{ label: '1 pc', pricePaise: 3_000 }] }
    expect(bulkProductsSchema.parse({ rows: [row] })).toEqual({ check: false, rows: [row] })
    expect(bulkProductsSchema.safeParse({ rows: [] }).success).toBe(false)
    expect(bulkProductsSchema.safeParse({ rows: Array(BULK_ROWS).fill(row) }).success).toBe(true)
    expect(bulkProductsSchema.safeParse({ rows: Array(BULK_ROWS + 1).fill(row) }).success).toBe(false)
    expect(bulkProductsSchema.safeParse({ check: 'yes', rows: [row] }).success).toBe(false)
  })
})

describe('the category of a row', () => {
  const nameOf = (written: string) => {
    const found = findCategory(categories, written)
    return typeof found === 'string' ? found : found.id
  }

  it('is found by its name, whatever the capitals and spaces', () => {
    expect(nameOf('Dairy')).toBe(id(1))
    expect(nameOf('  milk ')).toBe(id(2))
    expect(nameOf('Dairy > Milk')).toBe(id(2))
    expect(nameOf('staples › other')).toBe(id(5))
  })

  it('is the main one when a sub-category has the same name', () => {
    expect(nameOf('Bakery')).toBe(id(6))
    expect(nameOf('Bakery > Bakery')).toBe(id(7))
  })

  it('is refused when it does not exist, or when the name alone could be two', () => {
    expect(nameOf('Toys')).toBe('There is no category "Toys".')
    expect(nameOf('Staples > Milk')).toBe('There is no category "Staples > Milk".')
    expect(nameOf('Other')).toBe('More than one category is called "Other". Write it with its main category, such as Dairy > Other.')
    for (const empty of ['', '  ', 'Dairy >', '> Milk', 'a > b > c']) {
      expect(nameOf(empty), empty).toBe('Enter the category, such as Dairy, or Dairy > Milk.')
    }
  })
})

describe('the rows of a bulk upload', () => {
  const pack = { label: '500 g', pricePaise: 8_500, mrpPaise: 9_500, stock: 20 }
  const row = (change: object = {}) => ({ name: 'Toor dal', category: 'Staples', packs: [pack], ...change })
  const problemOf = (change: object, existing: string[] = []) => checkRows([row(change)], categories, existing)[0]?.problem

  it('makes a product of a row that is right', () => {
    const [checked] = checkRows([row({ brand: ' Tata ', packs: [pack, { label: '1 kg', pricePaise: 16_000 }] })], categories, ['Salt'])
    expect(checked).toEqual({
      name: 'Toor dal',
      problem: '',
      input: {
        name: 'Toor dal',
        brand: 'Tata',
        description: '',
        image: '',
        isAvailable: true,
        categoryId: id(3),
        packs: [pack, { label: '1 kg', pricePaise: 16_000, mrpPaise: 0, stock: null }],
      },
    })
  })

  it('never takes the id of a pack, which would be the pack of another product', () => {
    const [checked] = checkRows([row({ packs: [{ ...pack, id: id(99) }] })], categories, [])
    expect(checked?.input?.packs).toEqual([pack])
  })

  it('refuses a row by the rules of a single product', () => {
    expect(problemOf({ name: 'T' })).toBe('Enter a name.')
    expect(problemOf({ name: 'x'.repeat(121) })).toBe('The name can have 2 to 120 letters.')
    expect(problemOf({ category: 'Toys' })).toBe('There is no category "Toys".')
    expect(problemOf({ image: 'http://example.com/a.jpg' })).toBe('The photo link must start with https://')
    expect(problemOf({ packs: [] })).toBe('Add at least one pack size.')
    expect(problemOf({ packs: Array.from({ length: 11 }, (_, n) => ({ ...pack, label: `${n} kg` })) })).toBe('A product can have 1 to 10 pack sizes.')
    expect(problemOf({ packs: [pack, { ...pack, label: '500 G' }] })).toBe('Two pack sizes have the same name.')
  })

  it('refuses a bad price, and says which pack size it is when there are several', () => {
    expect(problemOf({ packs: [{ ...pack, pricePaise: 0 }] })).toBe('Enter a price.')
    expect(problemOf({ packs: [{ ...pack, pricePaise: 85.5 }] })).toBe('The price must be a whole number of paise, 0 or more.')
    expect(problemOf({ packs: [{ ...pack, pricePaise: -100 }] })).toBe('The price must be a whole number of paise, 0 or more.')
    expect(problemOf({ packs: [{ ...pack, pricePaise: 10_000_001 }] })).toBe('This price is too high.')
    expect(problemOf({ packs: [{ ...pack, mrpPaise: 8_000 }] })).toBe('The MRP cannot be below the price.')
    expect(problemOf({ packs: [{ ...pack, stock: 2.5 }] })).toBe('The stock must be a whole number from 0 to 100000.')
    expect(problemOf({ packs: [pack, { label: '1 kg', pricePaise: 16_000, mrpPaise: 15_000 }] })).toBe('Pack size 2: The MRP cannot be below the price.')
    expect(problemOf({ packs: [pack, { label: '1 kg', pricePaise: '160' }] })).toBe('Pack size 2: The price must be a whole number of paise, 0 or more.')
  })

  it('refuses a name the store has, and a name that is in the list twice', () => {
    expect(problemOf({}, ['toor  DAL'])).toBe('Your store already has a product with this name.')
    const checked = checkRows([row(), row({ name: ' toor dal' }), row({ name: 'Moong dal' })], categories, [])
    expect(checked.map(({ problem }) => problem)).toEqual(['', 'This name is in your list twice. Add the pack sizes to the first one.', ''])
  })

  it('judges every row by itself, so a wrong one never stops the others', () => {
    const checked = checkRows([null, 'Toor dal', row({ category: 'Toys' }), row(), { name: 'Rice' }], categories, [])
    expect(checked.map(({ name, input }) => [name, Boolean(input)])).toEqual([['', false], ['', false], ['Toor dal', false], ['Toor dal', true], ['Rice', false]])
    expect(checked.every(({ problem, input }) => (problem === '') === Boolean(input))).toBe(true)
  })
})
