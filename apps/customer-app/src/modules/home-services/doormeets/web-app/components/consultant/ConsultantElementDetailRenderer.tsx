/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../web/elements';
import React, { useState } from 'react';
import { 
  FiArrowLeft, 
  FiShare2, 
  FiHeart, 
  FiCheck, 
  FiChevronDown, 
  FiChevronRight,
  FiInfo,
  FiBox,
  FiLayers,
  FiDroplet,
  FiHome,
  FiShield,
  FiTag,
  FiFeather,
  FiGrid
} from '../../../web/icons';

import { ELEMENT_DESIGN_DEFAULTS } from '../interior/interiorDesignDefaults';
import InteriorPageSections from '../interior/InteriorPageSections';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

// Specialized SVG Icons matching exact user specifications reference image
const LeafSpecIcon = () => (
  <W.svg className="w-5 h-5 text-[#0F766E]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
    <W.path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
  </W.svg>
);

const CubeSpecIcon = () => (
  <W.svg className="w-5 h-5 text-[#0F766E]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.path d="m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
  </W.svg>
);

const PaletteSpecIcon = () => (
  <W.svg className="w-5 h-5 text-[#0F766E]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
    <W.circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
    <W.circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
    <W.circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
    <W.path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.563-2.512 5.563-5.563C22 6.5 17.5 2 12 2Z" />
  </W.svg>
);

const ProfileSpecIcon = () => (
  <W.svg className="w-5 h-5 text-[#0F766E]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.rect x="4" y="3" width="3.5" height="18" rx="1.5" />
    <W.rect x="10.25" y="3" width="3.5" height="18" rx="1.5" />
    <W.rect x="16.5" y="3" width="3.5" height="18" rx="1.5" />
  </W.svg>
);

const WoodTextureSpecIcon = () => (
  <W.svg className="w-5 h-5 text-[#0F766E]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.path d="M4 3v18" />
    <W.path d="M8 3c1 5-1 9 0 18" />
    <W.path d="M12 3c-1 4 1 8 0 18" />
    <W.path d="M16 3c1 6-1 12 0 18" />
    <W.path d="M20 3v18" />
  </W.svg>
);

const HouseSpecIcon = () => (
  <W.svg className="w-5 h-5 text-[#0F766E]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <W.path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <W.path d="M9 22V12h6v10" />
  </W.svg>
);

// Helper to render specification icons
const getSpecIcon = (spec) => {
  if (spec.iconUrl) {
    return <W.img src={spec.iconUrl} alt="" className="w-5 h-5 object-contain" />;
  }
  const type = (spec.icon || spec.label || '').toLowerCase();
  if (type.includes('material') || type.includes('leaf') || type.includes('eco')) {
    return <LeafSpecIcon />;
  }
  if (type.includes('size') || type.includes('dimension') || type.includes('panel') || type.includes('box')) {
    return <CubeSpecIcon />;
  }
  if (type.includes('col') || type.includes('paint') || type.includes('palette') || type.includes('finish')) {
    return <PaletteSpecIcon />;
  }
  if (type.includes('profile') || type.includes('slat') || type.includes('fluted') || type.includes('vertical')) {
    return <ProfileSpecIcon />;
  }
  if (type.includes('surface') || type.includes('texture') || type.includes('wood') || type.includes('pattern')) {
    return <WoodTextureSpecIcon />;
  }
  if (type.includes('application') || type.includes('room') || type.includes('indoor') || type.includes('home') || type.includes('wall')) {
    return <HouseSpecIcon />;
  }
  if (type.includes('warranty') || type.includes('guarantee') || type.includes('shield')) {
    return <FiShield className="w-5 h-5 text-[#0F766E]" />;
  }
  return <CubeSpecIcon />;
};

const ConsultantElementDetailRenderer = ({
  product,
  categoryName = 'Design',
  consultationFee = 0,
  consultationNote = '',
  onBack = () => {},
  onShare = () => {},
  onToggleLike = () => {},
  isLiked = false,
  onBookConsultation = () => {},
  onSelectProduct = null,
  isSelected = false,
  resolveImage = (url) => url,
  design: designProp = null
}) => {
  const d = { ...ELEMENT_DESIGN_DEFAULTS, ...(designProp || {}) };
  const [activeSlide, setActiveSlide] = useState(0);
  const [openAccordions, setOpenAccordions] = useState({});

  if (!product) return null;

  const images = (product.images && product.images.length > 0)
    ? product.images.map((img) => (typeof img === 'string' ? img : img.url)).filter(Boolean)
    : ['https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1200&auto=format&fit=crop&q=80'];

  const displaySlide = Math.min(activeSlide, images.length - 1);

  const toggleAccordion = (idx) => {
    setOpenAccordions(prev => ({
      ...prev,
      [idx]: !prev[idx]
    }));
  };

  const breadcrumbText = product.breadcrumb || `${categoryName}  >  Element`;
  const badgeText = product.badge || (Number(product.price) === 0 ? 'Included in this design' : '');

  // Only what the admin configured is shown - no placeholder specs / care text. A section with
  // nothing configured simply does not appear.
  const specifications = Array.isArray(product.specifications) ? product.specifications.filter((s) => s && (s.label || s.value)) : [];
  const includedItems = (Array.isArray(product.includedItems) && product.includedItems.length > 0)
    ? product.includedItems
    : (Array.isArray(product.features) ? product.features : []);
  const accordions = Array.isArray(product.accordions) ? product.accordions.filter((a) => a && (a.title || a.content)) : [];
  const disclaimer = product.disclaimer || '';

  const fitMode = product.imageFit || d.imageFit || 'contain';
  const aspect = product.imageAspectRatio || d.imageAspectRatio || '4/3';
  const aspectClass = (aspect === '1/1' || aspect === 'square')
    ? 'aspect-square'
    : aspect === '16/9'
    ? 'aspect-[16/9]'
    : 'aspect-[4/3] sm:aspect-[16/10]';
  const isContain = fitMode === 'contain';

  return (
    <W.div 
      className="w-full bg-white text-gray-900 select-none flex flex-col relative pb-28 font-body min-h-screen"
      style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}
    >
      {/* ── 1. TOP HERO IMAGE CAROUSEL ────────────────────────────────────────── */}
      <W.div className={`relative w-full ${aspectClass} bg-slate-100 overflow-hidden flex items-center justify-center`}>
        {isContain ? (
          <>
            <W.div
              className="absolute inset-0 bg-cover bg-center blur-2xl opacity-20 scale-110 pointer-events-none"
              style={{ backgroundImage: `url(${images[displaySlide]})` }}
            />
            <W.img
              src={images[displaySlide]}
              alt={product.name || 'Element'}
              className="relative max-w-full max-h-full object-contain pb-6 pt-2 px-3 transition-all duration-300 z-0 drop-shadow-xs"
            />
          </>
        ) : (
          <W.img
            src={images[displaySlide]}
            alt={product.name || 'Element'}
            className="w-full h-full object-cover transition-all duration-300"
          />
        )}

        {/* Top Controls Overlay */}
        <W.div className="absolute top-3 inset-x-3 flex items-center justify-between z-10">
          <W.button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/60 transition-all cursor-pointer shadow-sm"
            title="Back to Full Design"
          >
            <FiArrowLeft className="w-4 h-4" />
          </W.button>

          <W.div className="flex items-center gap-2">
            <W.button
              type="button"
              onClick={onShare}
              className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/60 transition-all cursor-pointer shadow-sm"
              title="Share"
            >
              <FiShare2 className="w-4 h-4" />
            </W.button>
          </W.div>
        </W.div>

        {/* Slide Counter Indicator (1 / 4) */}
        {images.length > 1 && (
          <W.div className="absolute bottom-8 right-3.5 bg-black/55 backdrop-blur-xs text-white px-2.5 py-0.5 rounded-full text-[11px] font-medium tracking-wider z-10">
            {displaySlide + 1} / {images.length}
          </W.div>
        )}

        {/* Carousel Dots */}
        {images.length > 1 && (
          <W.div className="absolute bottom-8 left-0 right-0 flex justify-center items-center gap-1.5 z-10">
            {images.map((_, n) => (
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

      {/* ── 2. ELEMENT DETAILS BODY (Rounded Top Curve) ────────────────────── */}
      <W.div className="relative -mt-5 z-10 bg-white rounded-t-[28px] px-4 pt-4 pb-4 space-y-4">
        {/* Breadcrumb & Titles */}
        <W.div className="space-y-1.5">
          {(
          <W.p className="text-[11px] font-medium text-blue-900/80 tracking-wide">
            {breadcrumbText}
          </W.p>
          )}

          <W.h1 className="text-xl font-bold text-[#0F766E] tracking-tight leading-tight">
            {product.name}
          </W.h1>

          {product.elementCode && (
            <W.p className="text-[11px] font-medium text-gray-500">
              Element ID: {product.elementCode}
            </W.p>
          )}

          {badgeText && (
            <W.div className="pt-0.5">
              <W.span className="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {badgeText}
              </W.span>
            </W.div>
          )}

          {(product.subtitle || product.description) && (
            <W.p className="text-xs text-gray-600 pt-1 leading-relaxed">
              {product.subtitle || product.description}
            </W.p>
          )}
        </W.div>

        {/* ── 3. PRICE BOX ──────────────────────────────────────────────────── */}
        <W.div className="rounded-2xl bg-[#F0F5FA] border border-[#E2ECF6] p-4 flex flex-col gap-1">
          <W.span className="text-[11px] text-gray-500 font-medium">
            {d.priceLabel}
          </W.span>
          <W.div className="flex items-baseline gap-1.5">
            <W.span className="text-2xl font-bold text-[#0F766E]">
              {Number(product.price) > 0 ? inr(product.price) : 'Included'}
            </W.span>
            {Number(product.price) > 0 && product.priceUnit && (
              <W.span className="text-sm font-semibold text-gray-600">
                / {product.priceUnit}
              </W.span>
            )}
          </W.div>
          {(
          <W.div className="flex items-center gap-1.5 text-[11.5px] font-medium text-emerald-700 mt-1">
            <W.div className="w-4 h-4 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
              <FiCheck className="w-2.5 h-2.5 stroke-[3] text-emerald-700" />
            </W.div>
            <W.span>{product.deliveryNote || 'Delivery & other charges included'}</W.span>
          </W.div>
          )}
        </W.div>

        {/* ── 4. PRODUCT SPECIFICATIONS ──────────────────────────────────────── */}
        {specifications.length > 0 && (
          <W.div className="space-y-2.5 pt-1">
            <W.h2 className="text-sm font-bold text-[#0F766E]">
              {d.specsTitle}
            </W.h2>

            <W.div className="grid grid-cols-2 gap-2.5">
              {specifications.map((spec, idx) => (
                <W.div
                  key={idx}
                  className="rounded-2xl border border-gray-200/80 bg-white p-3 flex items-center gap-3 shadow-2xs hover:border-gray-300 transition-all"
                >
                  <W.div className="w-11 h-11 rounded-full bg-[#F0F5FA] flex items-center justify-center shrink-0">
                    {getSpecIcon(spec)}
                  </W.div>
                  <W.div className="min-w-0 flex-1">
                    <W.p className="text-[11px] font-normal text-gray-500 leading-tight truncate">
                      {spec.label}
                    </W.p>
                    <W.p className="text-xs font-bold text-[#0F766E] mt-0.5 leading-tight truncate">
                      {spec.value}
                    </W.p>
                  </W.div>
                </W.div>
              ))}
            </W.div>
          </W.div>
        )}

        {/* ── 5. INCLUDED WITH THIS ELEMENT ─────────────────────────────────── */}
        {includedItems.length > 0 && (
          <W.div className="space-y-2.5 pt-1">
            <W.h2 className="text-sm font-bold text-[#0F766E]">
              {d.includedTitle}
            </W.h2>

            <W.div className="space-y-2">
              {includedItems.map((item, idx) => (
                <W.div key={idx} className="flex items-start gap-2.5 text-xs text-gray-700 font-medium">
                  <W.div className="w-4 h-4 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0 mt-0.5">
                    <FiCheck className="w-2.5 h-2.5 stroke-[3] text-emerald-700" />
                  </W.div>
                  <W.span className="leading-tight">{item}</W.span>
                </W.div>
              ))}
            </W.div>
          </W.div>
        )}

        {/* ── 6. ACCORDIONS / PRODUCT & CARE / INSTALLATION ──────────────────── */}
        {accordions.length > 0 && (
          <W.div className="space-y-2 pt-1">
            <W.div className="rounded-2xl border border-gray-200 divide-y divide-gray-100 bg-white overflow-hidden shadow-2xs">
              {accordions.map((acc, idx) => {
                const isOpen = !!openAccordions[idx];
                return (
                  <W.div key={idx}>
                    <W.button
                      type="button"
                      onClick={() => toggleAccordion(idx)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-gray-50/80 transition-colors cursor-pointer"
                    >
                      <W.div className="flex items-center gap-2.5">
                        <W.div className="w-5 h-5 flex items-center justify-center text-indigo-900">
                          {idx === 0 ? (
                            <W.svg className="w-4 h-4 text-indigo-950" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <W.path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                              <W.polyline points="14 2 14 8 20 8" />
                              <W.line x1="16" y1="13" x2="8" y2="13" />
                              <W.line x1="16" y1="17" x2="8" y2="17" />
                            </W.svg>
                          ) : (
                            <W.svg className="w-4 h-4 text-indigo-950" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <W.path d="m15 5 4 4" />
                              <W.path d="M13 7 4 16l-1 5 5-1 9-9" />
                            </W.svg>
                          )}
                        </W.div>
                        <W.span className="text-xs font-semibold text-gray-900">{acc.title}</W.span>
                      </W.div>
                      <FiChevronDown className={`w-4 h-4 shrink-0 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </W.button>
                    {isOpen && (
                      <W.div className="px-4 pb-3.5 text-xs text-gray-600 leading-relaxed whitespace-pre-line border-t border-gray-50 bg-gray-50/30 pt-2.5">
                        {acc.content}
                      </W.div>
                    )}
                  </W.div>
                );
              })}
            </W.div>
          </W.div>
        )}

        {/* ── 7. DISCLAIMER BANNER ──────────────────────────────────────────── */}
        <InteriorPageSections sections={product.pageSections || []} resolveImage={resolveImage} />

        {disclaimer && (
          <W.div className="rounded-2xl bg-[#F0F5FA] border border-[#E2ECF6] p-3.5 flex items-start gap-2.5 text-[11px] text-gray-600">
            <FiInfo className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <W.p className="leading-snug">{disclaimer}</W.p>
          </W.div>
        )}
      </W.div>

      {/* ── 8. STICKY BOTTOM ACTION BAR ────────────────────────────────────── */}
      <W.div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 px-4 py-3 flex items-center justify-between gap-3 shadow-lg max-w-md mx-auto">
        <W.div className="min-w-0">
          <W.p className="text-xs font-bold text-gray-900 leading-tight truncate">
            {consultationFee > 0 ? inr(consultationFee) : 'Free'}
            {consultationNote && <W.span className="font-normal text-gray-500"> • {consultationNote}</W.span>}
          </W.p>
          <W.button
            type="button"
            onClick={onBack}
            className="text-[11px] font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 mt-0.5 cursor-pointer"
          >
            ‹ {d.backLabel}
          </W.button>
        </W.div>

        <W.div className="flex items-center gap-2">
          {onSelectProduct && (
            <W.button
              type="button"
              onClick={() => onSelectProduct(product)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isSelected
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-300'
              }`}
            >
              {isSelected ? '✓ Selected' : '+ Select'}
            </W.button>
          )}

          <W.button
            type="button"
            onClick={onBookConsultation}
            className="px-4 py-2.5 rounded-xl bg-[#0F766E] text-white hover:bg-[#1A365D] text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0"
          >
            <W.span>{d.buttonLabel}</W.span>
            <FiChevronRight className="w-3.5 h-3.5" />
          </W.button>
        </W.div>
      </W.div>
    </W.div>
  );
};

export default ConsultantElementDetailRenderer;
