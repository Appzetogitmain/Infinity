/**
 * What people type or say for each module: its own names, then its services from docs/modules
 * and everyday words for them.
 */
const services = {
  mobility: [
    'mobility transport travel',
    'cab taxi bike auto rickshaw car rental rent ride driver chauffeur outstation trip airport railway station bus train school employee corporate wedding luxury sedan suv fleet wheelchair gaadi',
  ],
  food: [
    'food dining restaurant',
    'burger pizza sandwich wrap indian gujarati punjabi rajasthani chinese noodles manchurian rice pani puri dabeli pav bhaji chaat bakery cake pastry bread cookies sweets mithai namkeen dessert tea chai coffee juice shake catering birthday tiffin meal breakfast lunch dinner khana canteen diet jain vegan party table',
  ],
  grocery: [
    'grocery daily needs',
    'fruit vegetable sabzi organic dairy milk doodh curd paneer butter cheese bread pav bun toast rice wheat atta dal pulses oil ghee spices masala salt sugar biscuit snacks breakfast water juice drinks detergent tissue soap shampoo toothpaste baby diaper pet food kirana ration',
  ],
  'home-services': [
    'home service help',
    'cleaning cleaner safai kitchen chimney gas stove bathroom toilet tiles pest cockroach termite mosquito plumber plumbing tap pipe leakage drain electrical electrician bijli wiring switch fan light carpenter carpentry furniture door wardrobe painter painting ac appliance washing machine refrigerator fridge microwave sanitization disinfection gardener gardening lawn water tank shifting packing inspection maid',
  ],
  repairs: [
    'repair maintenance mechanic',
    'mobile phone screen battery charging laptop computer keyboard networking television tv led refrigerator fridge washing machine ac electrical electrician wiring circuit mcb plumber plumbing leakage drainage pipe vehicle car bike scooter tyre puncture furniture sofa chair bed table generator machinery amc',
  ],
  healthcare: [
    'healthcare health medical',
    'doctor physician specialist hospital clinic nurse attendant patient physiotherapy dental dentist teeth eye optical gynaecology maternity pregnancy paediatrician child elderly mental counsellor ambulance emergency checkup medicine dawai',
  ],
  fitness: [
    'fitness sports',
    'gym personal trainer training workout exercise yoga zumba swimming coaching cricket football badminton aerobics crossfit pilates nutrition diet weight academy ground court equipment',
  ],
  'pet-care': [
    'pet care animal',
    'veterinary vet doctor clinic grooming bathing boarding daycare walking training dog cat food accessories collar toys adoption sitting transport insurance photography livestock',
  ],
  warehousing: [
    'warehousing warehouse fulfilment fulfillment',
    'storage godown inventory stock pack dispatch dark store goods seller ecommerce cold packaging labelling returns logistics distribution rack audit transportation',
  ],
  b2b: [
    'b2b procurement business',
    'wholesale bulk fmcg supplier supplies vendor office stationery furniture industrial tools construction cement steel hardware packaging boxes labels electronics agriculture seeds fertilizer quotation grocery food medical',
  ],
  beauty: [
    'beauty salon spa parlour',
    'hair haircut barber styling colour skin facial cleanup makeup bridal bride party massage nail manicure pedicure grooming beard shaving cosmetics laser',
  ],
  laundry: [
    'laundry lifestyle',
    'wash washing dry drying cleaning clothes kapde garment iron ironing press shoe bag handbag carpet rug curtain sofa linen bedsheet blanket alteration tailor wardrobe errands dhobi',
  ],
} satisfies Record<string, [string, string]>

/** Words of a spoken sentence that say nothing about the service. */
const filler =
  /^(a|an|the|i|me|my|to|for|of|in|at|on|and|near|want|need|get|find|book|order|some|good|best|please|services?|mujhe|chahiye|karna|hai|ke|ki|ka|liye)$/

/** "plumber", "plumbers" and "plumbing" all become "plumb". */
const stem = (word: string) =>
  word.length > 4
    ? word.replace(/(ers?|ings?|ians?|ists?|ies|es|al|y|s|e)$/, '')
    : word.replace(/^(...)s$/, '$1')

/** 3 for the same word, 2 for another form of it, 1 for its first letters. */
function closeness(asked: string, words: string) {
  const scores = words
    .split(' ')
    .map((word) =>
      word === asked ? 3 : stem(word) === stem(asked) ? 2 : word.startsWith(stem(asked)) ? 1 : 0
    )
  return Math.max(...scores)
}

/** Modules that fit a typed or spoken text best. Works with single words, their beginnings and sentences. */
export function search(text: string) {
  const all = text.toLowerCase().match(/[a-z0-9]+/g) ?? []
  const useful = all.filter((word) => !filler.test(word))
  const scores = Object.entries(services).map(([id, [names, others]]) => {
    const points = (useful.length > 0 ? useful : all).map((word) => {
      const name = closeness(word, names)
      return Math.max(name && name + 1, closeness(word, others))
    })
    return [id, points.reduce((sum, point) => sum + point, 0)] as const
  })
  const best = Math.max(...scores.map(([, score]) => score))
  return best > 0 ? scores.filter(([, score]) => score === best).map(([id]) => id) : []
}
