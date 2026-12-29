/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../../web/elements';
import { document } from '../../../../../../web/dom';
import React, { useState, useEffect } from 'react';
import { FiX } from '../../../../../../web/icons';
import { themeColors } from '../../../../../theme';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Per-category "what am I actually paying for" breakdown — Urban Company style. Shows
 * Item Total / Instant / Other Taxes (platform fee + govt tax merged into one line, never split
 * apart for the customer) / Total, for exactly one category's own subtotal.
 *
 * Display-only: no vendor is matched yet at checkout time, so gstPercentage/commissionPercentage
 * are the admin's global defaults, not a real per-vendor figure — same spirit as Urban's own
 * "Est." prefix on its tax line. The three numbers always reconcile to the category's real
 * subtotal (no new charge, no change to what's actually billed).
 */
const CategoryBillBreakdownModal = ({
  isOpen,
  onClose,
  categoryTitle,
  subtotal = 0,
  instantFee = 0,
  // Flat fee for this category's cart being below its own Category.minCartAmount (see
  // minCartPricing.calculateMinCartCharge) — never taxed/split here, that only happens server-side
  // at completion. Added on top of the item/tax breakdown below exactly like instantFee is.
  minCartCharge = 0,
  gstPercentage = 18,
  commissionPercentage = 20,
  // A promo/coupon discount attributed to THIS category (Checkout only passes this when
  // appliedPromo.categoryTitle matches, i.e. the coupon was actually resolved against this
  // category — never a blanket cart-wide guess). Kept as its own line rather than baked into
  // `subtotal` so the item/tax split above stays the real pre-discount figures, and the discount
  // is visible here exactly like it already is in the main Payment Summary.
  discountAmount = 0,
  discountCode = ''
}) => {
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      document.body.style.position = 'fixed';
      document.body.style.width = '100%';
    } else {
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.width = '';
      setIsClosing(false);
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.width = '';
    };
  }, [isOpen]);

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      onClose();
      setIsClosing(false);
    }, 200);
  };

  if (!isOpen && !isClosing) return null;

  const taxableBase = subtotal / (1 + (gstPercentage || 0) / 100);
  const govtTax = subtotal - taxableBase;
  const platformFee = taxableBase * ((commissionPercentage || 0) / 100);
  const itemTotal = round2(subtotal - govtTax - platformFee);
  const otherTaxes = round2(subtotal - itemTotal);
  const total = round2(itemTotal + otherTaxes + instantFee + minCartCharge - (discountAmount || 0));

  return (
    <>
      <W.div
        className={`fixed inset-0 bg-black/50 z-50 transition-opacity ${isClosing ? 'opacity-0' : 'opacity-100'}`}
        onClick={handleClose}
      />
      <W.div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
        <W.div
          className={`w-full sm:max-w-md rounded-t-2xl sm:rounded-md shadow-2xl transition-all duration-300 ${
            isClosing ? 'translate-y-4 opacity-0' : 'translate-y-0 opacity-100'
          }`}
          style={{ backgroundColor: 'var(--card-bg)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <W.div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'var(--border)' }}>
            <W.h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>{categoryTitle}</W.h2>
            <W.button onClick={handleClose} className="p-1.5 rounded-full" style={{ color: 'var(--text-secondary)' }}>
              <FiX className="w-5 h-5" />
            </W.button>
          </W.div>

          <W.div className="px-5 py-4 space-y-3">
            <W.div className="flex justify-between items-center">
              <W.span className="text-sm" style={{ color: 'var(--text-secondary)' }}>Item total</W.span>
              <W.span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>₹{itemTotal.toLocaleString('en-IN')}</W.span>
            </W.div>
            {instantFee > 0 && (
              <W.div className="flex justify-between items-center">
                <W.span className="text-sm flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                  <W.span className="text-yellow-500">⚡</W.span> Instant
                </W.span>
                <W.span className="text-sm font-medium text-yellow-600">₹{instantFee.toLocaleString('en-IN')}</W.span>
              </W.div>
            )}
            <W.div className="flex justify-between items-center">
              <W.span className="text-sm" style={{ color: 'var(--text-secondary)' }}>Taxes & other</W.span>
              <W.span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>₹{otherTaxes.toLocaleString('en-IN')}</W.span>
            </W.div>
            {minCartCharge > 0 && (
              <W.div className="flex justify-between items-center">
                <W.span className="text-sm" style={{ color: 'var(--text-secondary)' }}>Minimum cart service charge</W.span>
                <W.span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>₹{minCartCharge.toLocaleString('en-IN')}</W.span>
              </W.div>
            )}
            {discountAmount > 0 && (
              <W.div className="flex justify-between items-center">
                <W.span className="text-sm font-medium text-indigo-600 flex items-center gap-1">
                  {discountCode && (
                    <W.span className="bg-indigo-50 text-indigo-600 text-[9px] font-black px-1.5 py-0.5 rounded uppercase">{discountCode}</W.span>
                  )}
                  Coupon Discount
                </W.span>
                <W.span className="text-sm font-bold text-indigo-600">-₹{discountAmount.toLocaleString('en-IN')}</W.span>
              </W.div>
            )}
            <W.div className="border-t pt-3 mt-1 flex justify-between items-center" style={{ borderColor: 'var(--border)' }}>
              <W.span className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>Total</W.span>
              <W.span className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>₹{total.toLocaleString('en-IN')}</W.span>
            </W.div>
          </W.div>

          <W.div className="px-5 pb-5">
            <W.button
              onClick={handleClose}
              className="w-full py-2 rounded-md text-xs font-semibold text-white transition-colors"
              style={{ backgroundColor: themeColors.button }}
            >
              Okay, got it
            </W.button>
          </W.div>
        </W.div>
      </W.div>
    </>
  );
};

export default CategoryBillBreakdownModal;
