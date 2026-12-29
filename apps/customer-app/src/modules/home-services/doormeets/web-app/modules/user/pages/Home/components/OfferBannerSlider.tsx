/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../../web/elements';
import { window, document } from '../../../../../../web/dom';
import React, { useState, useEffect } from 'react';
import { Swiper, SwiperSlide } from '../../../../../../web/swiper';
import { Autoplay, Pagination } from '../../../../../../web/swiper';
import { useNavigate } from '../../../../../../web/router';



const OfferBannerSlider = ({ banners, noPadding = false }) => {
  const navigate = useNavigate();

  if (!banners || banners.length === 0) return null;

  const handleBannerClick = (banner) => {
    const link = banner.link || banner.targetLink;
    if (link) {
      const cleanLink = link.trim();
      if (cleanLink.startsWith('http')) {
        window.open(cleanLink, '_blank');
      } else if (cleanLink.startsWith('/')) {
        navigate(cleanLink);
      } else if (cleanLink.startsWith('user/')) {
        navigate('/' + cleanLink);
      } else if (cleanLink.includes('/')) {
        navigate('/' + cleanLink);
      } else {
        navigate(`/user/category/${cleanLink}`);
      }
    } else if (banner.slug) {
      navigate(`/user/service/${banner.slug}`);
    } else if (banner.targetCategoryId || banner.categoryId) {
      const catId = banner.targetCategoryId || banner.categoryId;
      navigate(`/user/category/${catId}`);
    } else if (banner.scrollToSection) {
      const el = document.getElementById(banner.scrollToSection);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <W.div className={noPadding ? 'w-full h-full flex flex-col overflow-hidden' : 'px-3 md:px-5 mt-0.5 mb-3 md:mt-2 md:mb-6 w-full'}>
      <Swiper
        modules={[Autoplay, Pagination]}
        spaceBetween={12}
        slidesPerView={1}
        autoplay={{
          delay: 3000,
          disableOnInteraction: false,
        }}
        pagination={{
          clickable: true,
          dynamicBullets: true,
        }}
        breakpoints={{
          768: { slidesPerView: 1, spaceBetween: 0 },
          1024: { slidesPerView: 1, spaceBetween: 0 }
        }}
        className={`rounded-md overflow-hidden shadow-sm w-full offer-banner-swiper${noPadding ? ' offer-banner-sidebar' : ''}`}
        style={noPadding ? { height: '100%' } : undefined}
      >
        {banners.map((banner, index) => (
          <SwiperSlide
            key={banner._id || banner.id || index}
            className={`relative cursor-pointer active:scale-[0.98] transition-transform duration-200 overflow-hidden${noPadding ? ' !h-full' : ' h-full'}`}
          >
            <W.div 
              className="w-full h-full cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                handleBannerClick(banner);
              }}
            >
            {banner.mediaType === 'video' ? (
              <>
                <W.video
                  src={banner.imageUrl}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="hidden md:block w-full h-full object-cover"
                />
                <W.video
                  src={banner.mobileImageUrl || banner.imageUrl}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="block md:hidden w-full h-full object-cover"
                />
              </>
            ) : (
              <>
                <W.img
                  src={banner.imageUrl}
                  alt={banner.title}
                  className="hidden md:block w-full h-full object-cover contrast-[1.02] brightness-[1.01]"
                  style={{ imageRendering: '-webkit-optimize-contrast' }}
                  loading="lazy"
                />
                <W.img
                  src={banner.mobileImageUrl || banner.imageUrl}
                  alt={banner.title}
                  className="block md:hidden w-full h-full object-cover contrast-[1.02] brightness-[1.01]"
                  style={{ imageRendering: '-webkit-optimize-contrast' }}
                  loading="lazy"
                />
              </>
            )}
            {(() => {
              const badgeText = (banner.text || banner.title || banner.subtitle || '').trim();
              if (!badgeText || badgeText.toLowerCase() === 'offer banner') return null;
              return (
                <W.div className="absolute bottom-3 left-3 right-3 z-10 pointer-events-none">
                  <W.span className="inline-block px-3 py-1.5 bg-black/60 backdrop-blur-md text-white text-xs md:text-sm font-bold rounded-lg border border-white/20 shadow-md">
                    {badgeText}
                  </W.span>
                </W.div>
              );
            })()}
            </W.div>
          </SwiperSlide>
        ))}
      </Swiper>

      <W.style>{`
        .offer-banner-swiper {
          aspect-ratio: 2.5 / 1;
        }
        @media (min-width: 768px) {
          .offer-banner-swiper {
            aspect-ratio: 3.5 / 1;
          }
          .offer-banner-sidebar {
            aspect-ratio: unset !important;
            height: 100% !important;
          }
        }
        @media (min-width: 1024px) {
          .offer-banner-swiper {
            aspect-ratio: 4.2 / 1;
          }
          .offer-banner-sidebar {
            aspect-ratio: unset !important;
            height: 100% !important;
          }
        }
        .offer-banner-swiper .swiper-pagination-bullet-active {
          background: #2874f0 !important;
        }
        .offer-banner-swiper .swiper-pagination {
          bottom: 10px !important;
        }
      `}</W.style>
    </W.div>
  );
};

export default OfferBannerSlider;
