/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../web/elements';
import React, { useState } from 'react';
import { 
  FiCheck, 
  FiChevronDown, 
  FiChevronRight, 
  FiArrowLeft, 
  FiShare2, 
  FiHeart
} from '../../../web/icons';
import ConsultantElementDetailRenderer from './ConsultantElementDetailRenderer';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

// SVGs matching clean line-art icons in standard color
const SlatsIcon = () => (
  <W.svg className="w-5 h-5 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.rect x="3" y="3" width="18" height="18" rx="2" />
    <W.path d="M7 3v18" />
    <W.path d="M11 3v18" />
    <W.path d="M15 3v18" />
  </W.svg>
);

const TvUnitIcon = () => (
  <W.svg className="w-5 h-5 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.rect x="2" y="4" width="20" height="12" rx="2" />
    <W.line x1="6" y1="20" x2="18" y2="20" />
    <W.line x1="9" y1="16" x2="9" y2="20" />
    <W.line x1="15" y1="16" x2="15" y2="20" />
  </W.svg>
);

const LightBulbIcon = () => (
  <W.svg className="w-5 h-5 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.path d="M9 18h6" />
    <W.path d="M10 22h4" />
    <W.path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A6 6 0 0 0 12 2a6 6 0 0 0-4.5 9.5c.76.76 1.23 1.52 1.41 2.5" />
  </W.svg>
);

const WrenchIcon = () => (
  <W.svg className="w-5 h-5 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
  </W.svg>
);

const SofaIcon = () => (
  <W.svg className="w-5 h-5 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.path d="M4 11V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" />
    <W.path d="M2 11h20v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5z" />
    <W.path d="M4 18v3" />
    <W.path d="M20 18v3" />
    <W.path d="M9 11v4" />
    <W.path d="M15 11v4" />
  </W.svg>
);

const MaterialSampleIcon = () => (
  <W.svg className="w-5 h-5 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.rect x="5" y="3" width="14" height="18" rx="2" />
    <W.path d="M9 7h6" />
    <W.path d="M9 11h6" />
    <W.path d="M9 15h4" />
  </W.svg>
);

const StarIcon = () => (
  <W.svg className="w-5 h-5 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </W.svg>
);

const getPresetIcon = (type) => {
  switch ((type || '').toLowerCase()) {
    case 'tv':
    case 'screen':
      return <TvUnitIcon />;
    case 'led':
    case 'light':
    case 'lighting':
      return <LightBulbIcon />;
    case 'install':
    case 'installation':
    case 'service':
    case 'finishing':
      return <WrenchIcon />;
    case 'sofa':
    case 'furniture':
    case 'seating':
      return <SofaIcon />;
    case 'custom':
      return <StarIcon />;
    case 'base':
    case 'wall':
    case 'panel':
    default:
      return <SlatsIcon />;
  }
};

const getPriceDetailIcon = (itemOrType) => {
  if (!itemOrType) return <SlatsIcon />;
  if (typeof itemOrType === 'object') {
    if (itemOrType.iconUrl) {
      return <W.img src={itemOrType.iconUrl} alt="" className="w-5 h-5 object-contain" />;
    }
    if (typeof itemOrType.icon === 'string' && itemOrType.icon.startsWith('http')) {
      return <W.img src={itemOrType.icon} alt="" className="w-5 h-5 object-contain" />;
    }
    return getPresetIcon(itemOrType.icon);
  }
  if (typeof itemOrType === 'string' && itemOrType.startsWith('http')) {
    return <W.img src={itemOrType} alt="" className="w-5 h-5 object-contain" />;
  }
  return getPresetIcon(itemOrType);
};

const Faq = ({ items }) => {
  const [open, setOpen] = useState(null);
  if (!items?.length) return null;
  return (
    <W.div className="rounded-2xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
      {items.map((it, n) => (
        <W.div key={n}>
          <W.button
            type="button"
            onClick={() => setOpen(open === n ? null : n)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50/80 transition-colors"
          >
            <W.span className="text-xs font-semibold text-gray-900">{it.q}</W.span>
            <FiChevronDown className={`w-4 h-4 shrink-0 text-gray-400 transition-transform ${open === n ? 'rotate-180' : ''}`} />
          </W.button>
          {open === n && (
            <W.p className="px-4 pb-3 text-xs text-gray-600 whitespace-pre-line leading-relaxed">
              {it.a}
            </W.p>
          )}
        </W.div>
      ))}
    </W.div>
  );
};

const ConsultantPageRenderer = ({
  page,
  products = [],
  interactive = false,
  selectedProducts = [],
  onToggleProduct = () => {},
  onUpdateProductQuantity = () => {},
  setSelected = false,
  onToggleSet = () => {},
  onUpdateSetQuantity = () => {},
  showHowItWorks = false,
  onBookConsultation = () => {},
  onBack = () => {},
  onShare = () => {},
  onToggleLike = () => {},
  isLiked = false
}) => {
  const [activeSlide, setActiveSlide] = useState(0);
  const [activeElementDetail, setActiveElementDetail] = useState(null);

  // If viewing an individual element's detail page
  if (activeElementDetail) {
    return (
      <ConsultantElementDetailRenderer
        product={activeElementDetail}
        categoryName={page?.setTitle || 'Design Concept'}
        consultationFee={Number(page?.consultationFee) || 0}
        consultationNote={page?.consultationNote || ''}
        onBack={() => setActiveElementDetail(null)}
        onShare={onShare}
        onToggleLike={onToggleLike}
        isLiked={isLiked}
        onBookConsultation={onBookConsultation}
        onSelectProduct={interactive ? () => onToggleProduct(activeElementDetail) : null}
        isSelected={selectedProducts.some((s) => String(s.productId) === String(activeElementDetail._id))}
      />
    );
  }

  // The hero carousel must contain only the slides explicitly configured by the admin.
  // Product images belong to the products section below and should not become hero slides.
  const images = Array.from(new Set((page?.setImages || []).filter(Boolean)));

  const currentImages = images.length > 0 ? images : [
    'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1200&auto=format&fit=crop&q=80'
  ];

  const displaySlide = Math.min(activeSlide, currentImages.length - 1);

  // Breakdown items
  const breakdownItems = Array.isArray(page?.priceBreakdown) ? page.priceBreakdown : [];

  // Calculate estimated total
  const basePrice = Number(page?.setPrice) || 0;
  const breakdownExtra = breakdownItems
    .filter((it) => !it.isIncluded && Number(it.price) > 0)
    .reduce((sum, it) => sum + Number(it.price), 0);
  const estimatedTotal = breakdownExtra > 0 ? breakdownExtra : basePrice;

  const consultationFee = Number(page?.consultationFee) || 0;
  const consultationNote = page?.consultationNote || '';

  const isSelected = (p) => selectedProducts.some((s) => String(s.productId) === String(p._id));

  return (
    <W.div 
      className="w-full bg-white text-gray-900 select-none flex flex-col relative pb-24 font-body"
      style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}
    >
      {/* ── 1. TOP HERO IMAGE CAROUSEL ────────────────────────────────────────── */}
      <W.div className={`relative w-full ${page?.imageAspectRatio === '1/1' ? 'aspect-square' : page?.imageAspectRatio === '16/9' ? 'aspect-[16/9]' : 'aspect-[4/3]'} bg-slate-100 overflow-hidden flex items-center justify-center`}>
        {(page?.imageFit || 'contain') === 'contain' ? (
          <>
            <W.div
              className="absolute inset-0 bg-cover bg-center blur-2xl opacity-20 scale-110 pointer-events-none"
              style={{ backgroundImage: `url(${currentImages[displaySlide]})` }}
            />
            <W.img
              src={currentImages[displaySlide]}
              alt={page?.setTitle || 'Concept'}
              className="relative max-w-full max-h-full object-contain pb-6 pt-2 px-3 transition-all duration-300 z-0 drop-shadow-xs"
            />
          </>
        ) : (
          <W.img
            src={currentImages[displaySlide]}
            alt={page?.setTitle || 'Concept'}
            className="w-full h-full object-cover transition-all duration-300"
          />
        )}

        {/* Top Controls Overlay */}
        <W.div className="absolute top-3 inset-x-3 flex items-center justify-between z-10">
          <W.button
            type="button"
            onClick={onBack}
            className="w-8 h-8 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/60 transition-all cursor-pointer shadow-xs"
            title="Back"
          >
            <FiArrowLeft className="w-4 h-4" />
          </W.button>

          <W.div className="flex items-center gap-2">
            <W.button
              type="button"
              onClick={onShare}
              className="w-8 h-8 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/60 transition-all cursor-pointer shadow-xs"
              title="Share"
            >
              <FiShare2 className="w-3.5 h-3.5" />
            </W.button>
          </W.div>
        </W.div>

        {/* Slide Counter Indicator (1 / 5) */}
        {currentImages.length > 1 && (
          <W.div className="absolute bottom-7 right-3.5 bg-black/55 backdrop-blur-xs text-white px-2.5 py-0.5 rounded-full text-[11px] font-medium tracking-wider z-10">
            {displaySlide + 1} / {currentImages.length}
          </W.div>
        )}

        {/* Carousel Dots */}
        {currentImages.length > 1 && (
          <W.div className="absolute bottom-7 left-0 right-0 flex justify-center items-center gap-1.5 z-10">
            {currentImages.map((_, n) => (
              <W.button
                key={n}
                type="button"
                aria-label={`Slide ${n + 1}`}
                onClick={() => setActiveSlide(n)}
                className={`transition-all ${
                  n === displaySlide 
                    ? 'w-2 h-2 rounded-full bg-white' 
                    : 'w-1.5 h-1.5 rounded-full bg-white/40 border border-white/80'
                }`}
              />
            ))}
          </W.div>
        )}
      </W.div>

      {/* ── 2. CARD CONTENT CONTAINER (Rounded Sheet Overlap) ───────────────── */}
      <W.div className="relative -mt-5 z-10 bg-white rounded-t-[28px] px-4 pt-4 pb-6 space-y-4">
        
        {/* Concept Header */}
        <W.div className="space-y-1">
          {page?.conceptBadge && (
            <W.p className="text-[10px] font-semibold tracking-[0.15em] text-gray-500 uppercase">
              {page.conceptBadge}
            </W.p>
          )}
          <W.div className="text-xl font-bold text-gray-900 leading-tight">
            {page?.setTitle || 'Concept Design'}
          </W.div>
          
          {(Number(page?.setPrice) > 0 || page?.dimensionNote) && (
            <W.div className="flex items-baseline gap-1.5 flex-wrap pt-0.5">
              {Number(page?.setPrice) > 0 && (
                <W.span className="text-base font-bold text-gray-900">
                  Starts at {inr(page.setPrice)}
                </W.span>
              )}
              {page?.dimensionNote && (
                <W.span className="text-xs text-gray-500 font-normal">
                  {page.dimensionNote}
                </W.span>
              )}
            </W.div>
          )}

          {page?.extraCostNote && (
            <W.p className="text-xs text-gray-500 underline underline-offset-2 decoration-gray-300 pt-0.5">
              {page.extraCostNote}
            </W.p>
          )}
        </W.div>

        {interactive && Number(page?.setPrice) > 0 && (
          <W.div className={`rounded-2xl border p-3 flex items-center justify-between gap-3 ${setSelected ? 'border-indigo-300 bg-indigo-50' : 'border-gray-200 bg-white'}`}>
            <W.div className="min-w-0">
              <W.p className="text-xs font-bold text-gray-900 truncate">{page?.setTitle || 'Complete set'}</W.p>
              <W.p className="text-[11px] text-gray-500">Complete set · {inr(page.setPrice)}</W.p>
            </W.div>
            {setSelected ? (
              <W.div className="flex items-center gap-2 shrink-0">
                <W.button type="button" onClick={() => onUpdateSetQuantity(-1)} className="w-7 h-7 rounded-full border border-gray-300 font-bold">−</W.button>
                <W.span className="w-5 text-center text-sm font-bold">{selectedProducts.find((p) => p.isSet)?.quantity || 1}</W.span>
                <W.button type="button" onClick={() => onUpdateSetQuantity(1)} className="w-7 h-7 rounded-full bg-indigo-600 text-white font-bold">+</W.button>
                <W.button type="button" onClick={onToggleSet} className="text-[10px] font-bold text-red-600 ml-1">Remove</W.button>
              </W.div>
            ) : (
              <W.button type="button" onClick={onToggleSet} className="px-3 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold shrink-0">Select set</W.button>
            )}
          </W.div>
        )}

        {/* Price details / Estimated total sections were removed: prices are shown only as the starting price and per product. */}

        {/* ── 5. EXPLORE ELEMENT IMAGES (DYNAMIC PRODUCTS) ────────────────── */}
        {products.length > 0 && (
          <W.div className="space-y-2 pt-1">
            <W.div>
              <W.div className="text-sm font-bold text-gray-900">
                {page?.productsTitle || 'Explore Element Images'}
              </W.div>
              {page?.productsDescription && (
                <W.p className="text-[11px] text-gray-500 mt-0.5 leading-snug whitespace-pre-line">
                  {page.productsDescription}
                </W.p>
              )}
            </W.div>

            <W.div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {products.map((p, idx) => {
                const selected = isSelected(p);
                const img = p.images?.[0]?.url || currentImages[0];
                return (
                  <W.button
                    key={p._id || idx}
                    type="button"
                    onClick={() => setActiveElementDetail(p)}
                    className={`text-left rounded-2xl overflow-hidden border transition-all cursor-pointer flex flex-col bg-white shadow-2xs hover:shadow-md hover:border-indigo-200 group ${
                      selected ? 'border-[#0F766E] ring-1.5 ring-[#0F766E]' : 'border-gray-200'
                    }`}
                  >
                    <W.div className="aspect-[4/3] bg-gray-100 overflow-hidden relative">
                      <W.img src={img} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      {selected && (
                        <W.div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0F766E] text-white flex items-center justify-center shadow-xs">
                          <FiCheck className="w-3 h-3 stroke-[3]" />
                        </W.div>
                      )}
                    </W.div>
                    <W.div className="p-2.5 space-y-1">
                      <W.p className="text-xs font-bold text-gray-900 truncate leading-tight group-hover:text-indigo-600 transition-colors">
                        {p.name}
                      </W.p>
                      {/* Price is shown only inside the product's detail page. */}
                    </W.div>
                  </W.button>
                );
              })}
            </W.div>
          </W.div>
        )}

        {showHowItWorks && (
          <W.div className="rounded-2xl border border-gray-200 bg-gray-50 p-3.5 space-y-2.5">
            <W.p className="text-xs font-bold text-gray-900">How it works</W.p>
            {[
              ['Book a home consultation', 'Pay only the consultation fee now.'],
              ['Consultant visits your home', 'They measure, show the options above and note what suits your space.'],
              ['Get the final bill', 'Review the items and prices on your booking, then pay online or in cash - or skip if you do not need any.']
            ].map(([title, text], i) => (
              <W.div key={title} className="flex gap-2.5">
                <W.span className="w-5 h-5 rounded-full bg-[#0F766E] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</W.span>
                <W.div>
                  <W.p className="text-xs font-semibold text-gray-900 leading-tight">{title}</W.p>
                  <W.p className="text-[11px] text-gray-500 leading-snug">{text}</W.p>
                </W.div>
              </W.div>
            ))}
          </W.div>
        )}

        {interactive && selectedProducts.some((p) => !p.isSet) && (
          <W.div className="space-y-2 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-3">
            <W.p className="text-xs font-bold text-indigo-900">Selected products & quantities</W.p>
            {selectedProducts.filter((p) => !p.isSet).map((selected) => (
              <W.div key={selected.productId} className="flex items-center gap-2 rounded-xl bg-white border border-indigo-100 p-2">
                {selected.image && <W.img src={selected.image} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0" />}
                <W.span className="min-w-0 flex-1 text-xs font-semibold text-gray-800 truncate">{selected.name}</W.span>
                <W.button type="button" onClick={() => onUpdateProductQuantity(selected.productId, -1)} className="w-7 h-7 rounded-full border border-gray-300 font-bold">−</W.button>
                <W.span className="w-5 text-center text-sm font-bold">{selected.quantity || 1}</W.span>
                <W.button type="button" onClick={() => onUpdateProductQuantity(selected.productId, 1)} className="w-7 h-7 rounded-full bg-indigo-600 text-white font-bold">+</W.button>
              </W.div>
            ))}
          </W.div>
        )}

        {/* ── 6. MATERIAL SAMPLES AT HOME BANNER ────────────────────────────── */}
        {!!page?.showMaterialSampleBanner && (page?.materialSampleText || 'Touch & feel material samples at home') && (
          <W.div className="rounded-2xl border border-gray-200 bg-white px-3.5 py-3 flex items-center justify-between gap-3 shadow-2xs hover:border-gray-300 transition-all cursor-pointer">
            <W.div className="flex items-center gap-2.5 min-w-0">
              <W.div className="w-5 h-5 flex items-center justify-center shrink-0 text-gray-700">
                <MaterialSampleIcon />
              </W.div>
              <W.p className="text-xs font-semibold text-gray-900 leading-tight truncate">
                {page.materialSampleText || 'Touch & feel material samples at home'}
              </W.p>
            </W.div>
            <FiChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
          </W.div>
        )}

        {/* ── 7. OPTIONAL BLOCKS (FAQ / HIGHLIGHTS) ─────────────────────────── */}
        {page?.blocks?.length > 0 && (
          <W.div className="space-y-4 pt-2">
            {page.blocks.filter((b) => b.enabled !== false).map((b) => {
              if (b.type === 'faq' && b.data?.items?.length > 0) {
                return (
                  <W.div key={b.id} className="space-y-2">
                    <W.div className="text-sm font-bold text-gray-900">{b.data.title || 'FAQ'}</W.div>
                    <Faq items={b.data.items} />
                  </W.div>
                );
              }
              if (b.type === 'features' && b.data?.items?.length > 0) {
                return (
                  <W.div key={b.id} className="space-y-2">
                    <W.div className="text-sm font-bold text-gray-900">{b.data.title || 'Highlights'}</W.div>
                    <W.ul className="space-y-1.5 rounded-2xl border border-gray-200 p-4 bg-white shadow-2xs">
                      {b.data.items.map((it, n) => (
                        <W.li key={n} className="flex items-start gap-2 text-xs text-gray-700">
                          <FiCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <W.span>{it}</W.span>
                        </W.li>
                      ))}
                    </W.ul>
                  </W.div>
                );
              }
              // The remaining block types the admin's Page Builder can save. They used to be saved
              // but never drawn, so anything added besides FAQ/Highlights silently never reached
              // the customer. `set_price` and `products` are the built-in sections above.
              const d = b.data || {};
              if (b.type === 'heading' && d.text) {
                return (
                  <W.div key={b.id} className={`text-base font-bold text-gray-900 ${d.align === 'center' ? 'text-center' : ''}`}>
                    {d.text}
                  </W.div>
                );
              }
              if (b.type === 'text' && d.text) {
                return (
                  <W.p key={b.id} className="text-xs text-gray-600 leading-relaxed whitespace-pre-line">
                    {d.text}
                  </W.p>
                );
              }
              if (b.type === 'image' && d.url) {
                return (
                  <W.figure key={b.id} className="space-y-1.5">
                    <W.img src={d.url} alt={d.caption || ''} className="w-full rounded-2xl object-cover border border-gray-200" />
                    {d.caption && <W.figcaption className="text-[11px] text-gray-500 text-center">{d.caption}</W.figcaption>}
                  </W.figure>
                );
              }
              if (b.type === 'banner' && Array.isArray(d.images) && d.images.length > 0) {
                return (
                  <W.div key={b.id} className="relative rounded-2xl overflow-hidden border border-gray-200">
                    <W.img src={d.images[0]} alt={d.title || ''} className="w-full aspect-[16/9] object-cover" />
                    {(d.title || d.subtitle) && (
                      <W.div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 text-white">
                        {d.title && <W.p className="text-sm font-bold leading-tight">{d.title}</W.p>}
                        {d.subtitle && <W.p className="text-[11px] opacity-90 leading-tight mt-0.5">{d.subtitle}</W.p>}
                      </W.div>
                    )}
                  </W.div>
                );
              }
              if (b.type === 'gallery' && Array.isArray(d.images) && d.images.length > 0) {
                return (
                  <W.div key={b.id} className="space-y-2">
                    {d.title && <W.div className="text-sm font-bold text-gray-900">{d.title}</W.div>}
                    <W.div className="grid grid-cols-2 gap-2">
                      {d.images.map((src, n) => (
                        <W.img key={n} src={src} alt="" className="w-full aspect-[4/3] object-cover rounded-xl border border-gray-200" />
                      ))}
                    </W.div>
                  </W.div>
                );
              }
              if (b.type === 'video' && d.url) {
                const yt = String(d.url).match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
                return (
                  <W.div key={b.id} className="space-y-2">
                    {d.title && <W.div className="text-sm font-bold text-gray-900">{d.title}</W.div>}
                    <W.div className="rounded-2xl overflow-hidden border border-gray-200 aspect-video bg-black">
                      {yt ? (
                        <W.iframe
                          title={d.title || 'Video'}
                          src={`https://www.youtube.com/embed/${yt[1]}`}
                          className="w-full h-full"
                          allow="accelerometer; encrypted-media; picture-in-picture"
                          allowFullScreen
                        />
                      ) : (
                        <W.video src={d.url} controls className="w-full h-full" />
                      )}
                    </W.div>
                  </W.div>
                );
              }
              if (b.type === 'spacer') {
                return <W.div key={b.id} style={{ height: Math.min(Math.max(Number(d.height) || 16, 4), 120) }} />;
              }
              return null;
            })}
          </W.div>
        )}
      </W.div>

      {/* ── 8. STICKY BOTTOM CONSULTATION BOOKING BAR ──────────────────────── */}
      <W.div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-gray-200 px-4 py-2.5 z-30 shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
        <W.div className="max-w-md mx-auto flex items-center justify-between gap-2.5">
          <W.div className="flex min-w-0 flex-1 items-center">
            <W.div className="shrink-0">
              <W.p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider leading-none">
                Consultation
              </W.p>
              <W.p className="text-lg font-bold text-gray-900 leading-tight mt-0.5">
                {inr(consultationFee)}
              </W.p>
            </W.div>
            {consultationNote && (
              <W.div className="flex min-w-0 items-center pl-2 ml-2 border-l border-gray-200">
                <W.span className="block min-w-0 truncate text-[10px] text-gray-500 font-normal leading-tight">
                  {consultationNote}
                </W.span>
              </W.div>
            )}
          </W.div>

          <W.button
            type="button"
            onClick={onBookConsultation}
            className="min-w-0 max-w-[62%] shrink-0 px-3 py-2.5 bg-[#0F766E] hover:bg-[#0A1A33] active:scale-[0.98] text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <W.span className="truncate">Book at-home Consultation</W.span>
            <FiChevronRight className="w-3.5 h-3.5 shrink-0" />
          </W.button>
        </W.div>
      </W.div>
    </W.div>
  );
};

export default ConsultantPageRenderer;
