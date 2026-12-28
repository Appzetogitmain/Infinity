import { adoption } from './adoption.feature'
import { features } from './features'
import { insurance } from './insurance.feature'
import { livestock } from './livestock.feature'
import { packs } from './packs.feature'
import { photography } from './photography.feature'
import { shop } from './shop.feature'
import { sitting } from './sitting.feature'
import { training } from './training.feature'
import { transport } from './transport.feature'

/** Every feature that joined after the first release. A file that starts something (the routes, the worker) imports this. */
features.splice(0, features.length, packs, sitting, training, shop, transport, photography, adoption, insurance, livestock)
