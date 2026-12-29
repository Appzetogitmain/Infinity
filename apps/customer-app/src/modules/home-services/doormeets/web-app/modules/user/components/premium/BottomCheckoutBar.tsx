/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import React from 'react';
import PriceTag from './PriceTag';

const BottomCheckoutBar = ({ total, originalTotal, buttonText = 'Checkout', onClick, note = 'Inclusive of taxes and charges', label = 'Total payable', hasBottomNav = false }) => {
  return (
    <W.div 
      className={`fixed inset-x-0 ${hasBottomNav ? 'bottom-[68px] pb-3' : 'bottom-0'} z-30 border-t px-4 pt-3 backdrop-blur-xl`}
      style={{
        backgroundColor: 'var(--background)',
        borderColor: 'var(--border)',
        ...(hasBottomNav ? {} : { paddingBottom: 'var(--bottom-bar-pb)' })
      }}
    >
      <W.div 
        className="mx-auto flex max-w-7xl items-center justify-between gap-3 rounded-md border px-3.5 py-2 shadow-[0_8px_24px_rgba(17,24,39,0.06)]"
        style={{
          backgroundColor: 'var(--card-bg)',
          borderColor: 'var(--border)'
        }}
      >
        <W.div>
          <W.div className="text-[9px] font-medium uppercase tracking-[0.18em]" style={{ color: 'var(--text-muted)' }}>{label}</W.div>
          <W.div className="flex items-baseline gap-1.5 mt-0.5 font-black text-base" style={{ color: 'var(--text-primary)' }}>
            <W.span>₹{total}</W.span>
            {originalTotal && Number(originalTotal) > Number(total) && (
              <W.span className="text-[11px] line-through font-normal" style={{ color: 'var(--text-muted)' }}>₹{originalTotal}</W.span>
            )}
          </W.div>
          <W.div className="mt-0.5 text-[9px] leading-none" style={{ color: 'var(--text-secondary)' }}>{note}</W.div>
        </W.div>
        <W.button 
          type="button" 
          onClick={onClick} 
          className="rounded-md px-4 py-2 text-xs font-bold shadow-md transition-transform hover:scale-[1.02] text-white"
          style={{
            backgroundColor: 'var(--primary)'
          }}
        >
          {buttonText}
        </W.button>
      </W.div>
    </W.div>
  );
};

export default BottomCheckoutBar;


