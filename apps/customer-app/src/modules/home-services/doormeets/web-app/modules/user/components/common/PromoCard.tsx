/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import React, { memo } from 'react';
import { themeColors } from '../../../../theme';
import OptimizedImage from '../../../../components/common/OptimizedImage';
import OptimizedVideo from '../../../../components/common/OptimizedVideo';

const PromoCard = memo(({ title, subtitle, buttonText, image, onClick, className = '' }) => {
  const isVideo = image && (
    image.includes('video/upload') ||
    image.match(/\.(mp4|webm|ogg|mov)$|^https:\/\/res\.cloudinary\.com.*\/video\//i)
  );

  return (
    <W.div
      className="relative rounded-md sm:rounded-xl overflow-hidden min-w-[270px] xs:min-w-[300px] sm:min-w-[340px] md:min-w-[400px] h-[135px] sm:h-44 md:h-56 cursor-pointer transition-all duration-300 hover:shadow-xl hover:scale-[1.02] active:scale-95"
      style={{
        boxShadow: themeColors.cardShadow,
        border: themeColors.cardBorder,
        backdropFilter: 'blur(10px)'
      }}
      onClick={onClick}
    >
      {image ? (
        isVideo ? (
          <OptimizedVideo
            src={image}
            className="w-full h-full object-cover"
            autoPlay
            loop
            muted
            playsInline
          />
        ) : (
          <OptimizedImage
            src={image}
            alt={title || 'Promo'}
            className="w-full h-full object-cover"
          />
        )
      ) : (
        <W.div className="w-full h-full flex items-center justify-center bg-gray-200">
          <W.span className="text-gray-400 text-sm">Image</W.span>
        </W.div>
      )}
    </W.div>
  );
});

PromoCard.displayName = 'PromoCard';

export default PromoCard;
