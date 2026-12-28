/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import { document } from '../../../../../web/dom';
import React, { useState } from 'react';
import { createPortal } from '../../../../../web/portal';
import { motion } from '../../../../../web/motion';
import { FiPlus, FiMinus, FiStar, FiCalendar, FiX } from '../../../../../web/icons';
import { toAssetUrl } from './cartUtils';

/* ── helper: compute visit dates from workflow steps ─────────── */
const computeVisitDates = (workflow) => {
  if (!workflow?.steps?.length) return [];
  const today = new Date();
  let cumulativeDays = 0;

  return workflow.steps
    .slice()
    .sort((a, b) => (a.sequence || 0) - (b.sequence || 0))
    .map((step, idx) => {
      cumulativeDays += step.daysAfterPreviousVisit || 0;
      const visitDate = new Date(today);
      visitDate.setDate(today.getDate() + cumulativeDays);
      return {
        sequence: idx + 1,
        title: step.title,
        date: visitDate,
        daysOffset: cumulativeDays,
        isToday: cumulativeDays === 0
      };
    });
};

const formatDate = (date) => {
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};
/* ─────────────────────────────────────────────────────────────── */

const ServiceCard = ({ service, quantity = 0, onAdd, onIncrease, onDecrease, onOpen }) => {
  const [showVisitsModal, setShowVisitsModal] = useState(false);
  return (
    <motion.article
      whileHover={{ y: -2 }}
      onClick={() => onOpen?.(service)}
      className="rounded-md border p-4 md:p-6 shadow-[0_4px_20px_rgba(17,24,39,0.02)] transition-all cursor-pointer flex justify-between items-center gap-4 md:gap-6 min-h-[110px] md:min-h-[160px]"
      style={{
        backgroundColor: 'var(--surface)',
        borderColor: 'var(--border)'
      }}
    >
      {/* Left side details */}
      <W.div className="flex-1 flex flex-col justify-between min-w-0">
        <W.div>
          <W.h3 className="text-sm md:text-base font-semibold tracking-tight leading-snug line-clamp-2" style={{ color: 'var(--text-primary)' }}>
            {service.title ? service.title.charAt(0).toUpperCase() + service.title.slice(1).toLowerCase() : ''}
          </W.h3>

          {/* Real admin-set rating/review count only — no "4.5 (1.2k reviews)" placeholder on a
              service nobody has actually rated. */}
          {(service.rating > 0 || service.reviews) && (
            <W.div className="flex items-center gap-1 mt-0.5 md:mt-1.5 text-xs md:text-sm font-normal" style={{ color: 'var(--text-secondary)' }}>
              {service.rating > 0 && (
                <W.span className="flex items-center gap-0.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
                  <FiStar className="w-3 h-3 md:w-3.5 md:h-3.5" style={{ fill: 'var(--text-secondary)', color: 'var(--text-secondary)' }} />
                  {service.rating}
                </W.span>
              )}
              {service.reviews && <W.span>({service.reviews} reviews)</W.span>}
            </W.div>
          )}

          {(service.serviceType !== 'package_base' || !service.packages || service.packages.length === 0) && (
            <W.div className="mt-1.5 md:mt-2.5 flex items-baseline gap-1.5">
              {service.isPaintingEstimate ? (
                <W.span className="text-xs md:text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Starts at ₹{Number(service.estimateStartsAt || 0).toLocaleString('en-IN')}{service.estimateHours ? ` • ${service.estimateHours} hrs` : ''}
                </W.span>
              ) : service.isPriceDisclosed === false ? (
                <W.span className="text-[10px] md:text-xs font-black uppercase tracking-tighter px-1.5 py-0.5 rounded-md border" style={{ color: 'var(--text-muted)', borderColor: 'var(--border)' }}>
                  Price not set
                </W.span>
              ) : (
                <>
                  <W.span className="text-sm md:text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    {service.variants && service.variants.length > 0 ? `Starting from ₹${service.price}` : `₹${service.price}`}
                  </W.span>
                  {service.originalPrice && Number(service.originalPrice) > Number(service.price) && (
                    <W.span className="text-xs md:text-sm line-through font-normal" style={{ color: 'var(--text-muted)' }}>₹{service.originalPrice}</W.span>
                  )}
                </>
              )}
            </W.div>
          )}
        </W.div>

        {/* Divider and description */}
        {service.description ? (
          <W.div className="mt-2.5 md:mt-3.5">
            <W.div className="border-t w-full my-1.5 md:my-2" style={{ borderColor: 'var(--border)' }} />
            <W.p className="text-[11px] md:text-xs leading-relaxed line-clamp-2 font-normal mb-2" style={{ color: 'var(--text-secondary)' }}>
              {service.description}
            </W.p>
          </W.div>
        ) : null}

          {/* Multi-Visit Schedule Timeline */}
          {service.serviceType === 'multi_visit' && service.workflow?.steps?.length > 0 && (() => {
            const visits = computeVisitDates(service.workflow);
            if (!visits.length) return null;
            return (
              <>
                <W.button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowVisitsModal(true);
                  }}
                  className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 text-[9px] md:text-[10px] font-bold border border-indigo-100/50 dark:border-indigo-900/30 hover:bg-indigo-100/50 transition-all cursor-pointer"
                >
                  <FiCalendar className="w-3 h-3 md:w-3.5 md:h-3.5" />
                  <W.span>{visits.length} Scheduled Visits</W.span>
                </W.button>

                {showVisitsModal && createPortal(
                  <W.div 
                    className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[9999] flex items-center justify-center p-4"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowVisitsModal(false);
                    }}
                  >
                    <W.div 
                      className="rounded-xl p-5 w-full max-w-sm shadow-2xl space-y-4 border animate-in fade-in zoom-in-95 duration-200"
                      style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <W.div className="flex justify-between items-center border-b pb-3" style={{ borderColor: 'var(--border)' }}>
                        <W.span className="font-bold text-sm flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
                          <FiCalendar className="w-4 h-4 text-indigo-500" /> {visits.length} Scheduled Visits
                        </W.span>
                        <W.button
                          type="button"
                          onClick={() => setShowVisitsModal(false)}
                          className="p-1 rounded-full transition-colors cursor-pointer"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <FiX className="w-4 h-4" />
                        </W.button>
                      </W.div>
                      <W.div className="space-y-3 py-1 max-h-[60vh] overflow-y-auto pr-1">
                        {visits.map((v, i) => (
                          <W.div key={i} className="flex gap-3 items-start p-3 rounded-xl border text-xs" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)' }}>
                            <W.span className="w-2 h-2 rounded-full bg-indigo-500 mt-1.5 shrink-0" />
                            <W.div className="flex-1">
                              <W.div className="font-bold" style={{ color: 'var(--text-primary)' }}>Visit {v.sequence}</W.div>
                              <W.div className="mt-0.5 font-medium text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                {v.daysOffset === 0 ? 'Today' : `After ${v.daysOffset} days`} ({formatDate(v.date)})
                              </W.div>
                            </W.div>
                          </W.div>
                        ))}
                      </W.div>
                    </W.div>
                  </W.div>,
                  document.body
                )}
              </>
            );
          })()}
        </W.div>

      {/* Right side image/video + absolute button */}
      <W.div className="relative w-24 h-24 md:w-32 md:h-32 shrink-0 rounded-md overflow-visible">
        <W.div className="w-full h-full rounded-md overflow-hidden bg-slate-100 dark:bg-zinc-800 border relative" style={{ borderColor: 'var(--border)' }}>
          {(() => {
            const mediaUrl = toAssetUrl(service.image || service.icon || service.iconUrl || service.videoUrl || service.video);
            if (!mediaUrl) {
              return <W.div className="w-full h-full bg-slate-200 dark:bg-zinc-700" />;
            }

            const isVideo = /\.(mp4|webm|mov|mkv|avi|ogg)($|\?)/i.test(mediaUrl) || mediaUrl.includes('/video/upload/');

            if (isVideo) {
              return (
                <W.video
                  src={mediaUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    // Fallback to img if video fails
                    e.target.style.display = 'none';
                  }}
                />
              );
            }

            return (
              <W.img
                src={mediaUrl}
                alt={service.title}
                className="h-full w-full object-cover"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = 'https://images.unsplash.com/photo-1581092921461-eab62e97a780?w=300&auto=format&fit=crop&q=80';
                }}
              />
            );
          })()}
        </W.div>

        {/* Absolute Add Button / Quantity controls centered at the bottom overlap */}
        <W.div className="absolute -bottom-3 left-1/2 -translate-x-1/2 z-10">
          {(() => {
            const hasVariants = Array.isArray(service.variants) && service.variants.length > 0;
            const hasPackages = Array.isArray(service.packages) && service.packages.length > 0;
            const hasSubItems = hasVariants || hasPackages;

            if (hasSubItems) {
              // Service WITH variants or packages
              if (quantity > 0) {
                return (
                  <W.button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen?.(service);
                    }}
                    className="w-[72px] h-[28px] md:w-[84px] md:h-[32px] bg-white dark:bg-zinc-900 border border-emerald-600 dark:border-emerald-500 rounded-lg text-emerald-700 dark:text-emerald-400 font-bold text-xs md:text-sm shadow-md hover:bg-emerald-50 dark:hover:bg-zinc-800 active:scale-95 transition-all flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <W.span>Added</W.span>
                    <W.span className="text-[10px] md:text-xs font-black">✓</W.span>
                  </W.button>
                );
              }

              return (
                <W.button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen?.(service);
                  }}
                  className="w-[72px] h-[28px] md:w-[84px] md:h-[32px] bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 rounded-lg text-slate-800 dark:text-white font-bold text-xs md:text-sm shadow-md hover:shadow-lg hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-0.5 cursor-pointer"
                  style={{ color: '#0F766E' }}
                >
                  <W.span>Add</W.span>
                  <W.span className="text-[10px] md:text-xs font-semibold">+</W.span>
                </W.button>
              );
            }

            // Service WITHOUT variants or packages: Show -,+ stepper when quantity > 0
            if (quantity > 0) {
              return (
                <W.div 
                  onClick={(e) => e.stopPropagation()}
                  className="w-[72px] h-[28px] md:w-[84px] md:h-[32px] bg-white dark:bg-zinc-900 border border-violet-200 dark:border-zinc-700 rounded-lg text-slate-800 dark:text-white font-bold text-xs md:text-sm shadow-md flex items-center justify-between px-1.5"
                >
                  <W.button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDecrease?.(service);
                    }}
                    className="w-5 h-5 md:w-6 md:h-6 hover:bg-violet-100 dark:hover:bg-zinc-800 rounded-full flex items-center justify-center text-sm md:text-base cursor-pointer"
                    style={{ color: '#0F766E' }}
                  >
                    -
                  </W.button>
                  <W.span className="font-extrabold text-[11px] md:text-xs text-slate-800 dark:text-white">{quantity}</W.span>
                  <W.button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onIncrease?.(service);
                    }}
                    className="w-5 h-5 md:w-6 md:h-6 hover:bg-violet-100 dark:hover:bg-zinc-800 rounded-full flex items-center justify-center text-sm md:text-base cursor-pointer"
                    style={{ color: '#0F766E' }}
                  >
                    +
                  </W.button>
                </W.div>
              );
            }

            return (
              <W.button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAdd?.(service);
                }}
                className="w-[72px] h-[28px] md:w-[84px] md:h-[32px] bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 rounded-lg text-slate-800 dark:text-white font-bold text-xs md:text-sm shadow-md hover:shadow-lg hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-0.5 cursor-pointer"
                style={{ color: '#0F766E' }}
              >
                <W.span>Add</W.span>
                <W.span className="text-[10px] md:text-xs font-semibold">+</W.span>
              </W.button>
            );
          })()}
        </W.div>
      </W.div>
    </motion.article>
  );
};

export default ServiceCard;
