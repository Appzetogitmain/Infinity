/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import React from 'react';

const PriceTag = ({ price, originalPrice, className = '' }) => {
  return (
    <W.div className={`flex items-end gap-2 ${className}`}>
      <W.span className="text-2xl font-normal text-[#0F766E]">₹{price}</W.span>
      {originalPrice && Number(originalPrice) > Number(price) ? <W.span className="text-sm text-gray-400 line-through font-normal">₹{originalPrice}</W.span> : null}
    </W.div>
  );
};

export default PriceTag;
