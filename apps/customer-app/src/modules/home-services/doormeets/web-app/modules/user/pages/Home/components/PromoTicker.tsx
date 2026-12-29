/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../../web/elements';
import React from 'react';

const PromoTicker = ({ promos = [] }) => {
  if (!promos || promos.length === 0) return null;

  // Format promo messages
  const tickerItems = promos.map(promo => {
    const discountText = promo.discountType === 'percentage' 
      ? `${promo.discountValue}% OFF` 
      : `₹${promo.discountValue} OFF`;
      
    const minOrderText = promo.minOrderValue > 0 
      ? ` (Min Order: ₹${promo.minOrderValue})` 
      : '';
      
    const appliesToText = promo.appliesTo === 'all' 
      ? 'all bookings' 
      : promo.appliesTo === 'category' && promo.categoryId?.title
      ? `on ${promo.categoryId.title}`
      : promo.appliesTo === 'service' && promo.serviceId?.title
      ? `on ${promo.serviceId.title}`
      : 'selected items';

    return `Use code ${promo.code} to get ${discountText} ${appliesToText}${minOrderText}`;
  });

  return (
    <W.div className="relative w-full overflow-hidden bg-white border-y border-white/50 py-2.5 select-none z-10 -mt-5 mb-4">
      <W.div className="flex whitespace-nowrap">
        {/* First marquee list */}
        <W.div className="animate-marquee flex gap-10 pr-10 text-[#0F766E] text-xs font-bold tracking-wide uppercase shrink-0">
          {tickerItems.map((item, idx) => (
            <W.span key={idx} className="inline-flex items-center gap-2">
              <W.span className="text-sm">🎟️</W.span> {item}
            </W.span>
          ))}
        </W.div>
        {/* Duplicated list to make loop seamless */}
        <W.div className="animate-marquee flex gap-10 pr-10 text-[#0F766E] text-xs font-bold tracking-wide uppercase shrink-0" aria-hidden="true">
          {tickerItems.map((item, idx) => (
            <W.span key={`dup-${idx}`} className="inline-flex items-center gap-2">
              <W.span className="text-sm">🎟️</W.span> {item}
            </W.span>
          ))}
        </W.div>
      </W.div>
      
      {/* CSS marquee logic */}
      <W.style>{`
        @keyframes marquee {
          0% { transform: translateX(0%); }
          100% { transform: translateX(-100%); }
        }
        .animate-marquee {
          animation: marquee 30s linear infinite;
        }
        /* pause on hover to let users read detail comfortably, but not on touch devices via tap */
        @media (hover: hover) {
          .relative:hover .animate-marquee {
            animation-play-state: paused;
          }
        }
      `}</W.style>
    </W.div>
  );
};

export default PromoTicker;
