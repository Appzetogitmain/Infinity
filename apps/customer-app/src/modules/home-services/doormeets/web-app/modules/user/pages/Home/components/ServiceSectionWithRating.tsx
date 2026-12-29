/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../../web/elements';
import { window, MutationObserver } from '../../../../../../web/dom';
import React, { useRef, useState, useEffect } from 'react';
import ServiceWithRatingCard from '../../../components/common/ServiceWithRatingCard';
import ScrollArrowButton from '../../../components/common/ScrollArrowButton';

const ServiceSectionWithRating = React.memo(({ title, subtitle, services, onSeeAllClick, onServiceClick, onAddClick, compact = false }) => {
  const containerRef = useRef(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(true);

  const serviceList = services || [];

  const handleScroll = () => {
    if (containerRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = containerRef.current;
      setShowLeftArrow(scrollLeft > 10);
      setShowRightArrow(scrollLeft < scrollWidth - clientWidth - 5);
    }
  };

  useEffect(() => {
    handleScroll();
    
    const timer1 = setTimeout(handleScroll, 100);
    const timer2 = setTimeout(handleScroll, 600);

    window.addEventListener('resize', handleScroll);
    
    let observer;
    if (containerRef.current) {
      observer = new MutationObserver(handleScroll);
      observer.observe(containerRef.current, { childList: true, subtree: true });
    }

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      window.removeEventListener('resize', handleScroll);
      if (observer) observer.disconnect();
    };
  }, [serviceList]);

  const scrollByOneCard = (direction) => {
    if (containerRef.current && containerRef.current.children.length > 0) {
      const cardWidth = containerRef.current.children[0].offsetWidth;
      const gap = 16;
      containerRef.current.scrollBy({ left: direction * (cardWidth + gap), behavior: 'smooth' });
    }
  };

  return (
    <W.div className="mt-5 mb-1 md:my-6 px-3 md:px-5 w-full">
      {/* Header row: title + "See all" inline on same line */}
      <W.div className="mb-2.5 md:mb-4 flex items-center gap-3">
        <W.h2 className="text-[15.5px] md:text-[22px] font-medium md:font-extrabold tracking-tight leading-[1.2]" style={{ color: 'var(--text-primary)' }}>
          {title}
        </W.h2>
        {onSeeAllClick && (
          <W.button
            onClick={onSeeAllClick}
            className="text-[13px] font-semibold text-[#0F766E] hover:opacity-80 transition-opacity flex items-center gap-0.5"
          >
            See all
            <W.svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <W.path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </W.svg>
          </W.button>
        )}
      </W.div>

      {/* Carousel Wrapper */}
      <W.div className="relative group" style={{ overflow: 'visible' }}>
        {showLeftArrow && (
          <ScrollArrowButton
            direction="left"
            onClick={() => scrollByOneCard(-1)}
            className="left-0 md:-left-4 top-[35%] -translate-y-1/2"
          />
        )}
        
        {showRightArrow && (
          <ScrollArrowButton
            direction="right"
            onClick={() => scrollByOneCard(1)}
            className="right-0 md:-right-4 top-[35%] -translate-y-1/2"
          />
        )}

        <W.div
          ref={containerRef}
          onScroll={handleScroll}
          className="flex gap-2.5 sm:gap-4 overflow-x-auto pb-1 pr-6 scrollbar-hide snap-x snap-mandatory scroll-smooth"
        >
          {serviceList.map((service) => (
            <W.div key={service.id} className="snap-start shrink-0">
              <ServiceWithRatingCard
                title={service.title}
                rating={service.rating}
                reviews={service.reviews}
                price={service.price}
                originalPrice={service.originalPrice}
                discount={service.discount}
                image={service.image}
                compact={compact}
                slug={service.slug}
                onClick={() => onServiceClick?.(service)}
                onAddClick={() => onAddClick?.(service)}
              />
            </W.div>
          ))}
        </W.div>
      </W.div>
    </W.div>
  );
});

ServiceSectionWithRating.displayName = 'ServiceSectionWithRating';

export default ServiceSectionWithRating;


