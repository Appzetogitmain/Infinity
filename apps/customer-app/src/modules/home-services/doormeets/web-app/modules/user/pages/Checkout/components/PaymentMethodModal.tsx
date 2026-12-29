/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../../web/elements';
import { document } from '../../../../../../web/dom';
import React, { useState, useEffect } from 'react';
import { FiX, FiCreditCard, FiSmartphone, FiHome, FiInfo } from '../../../../../../web/icons';
import { themeColors } from '../../../../../theme';

/**
 * Payment method (Online / Pay At Home) is chosen here — a popup shown right when the customer
 * taps the main booking CTA, just before vendor search starts — instead of an always-visible
 * inline section on the checkout page itself.
 */
const PaymentMethodModal = ({
  isOpen,
  onClose,
  paymentMethod,
  setPaymentMethod,
  isCodAvailable = true,
  onlineDisabled = false,
  finalCodAdvanceAmount = 0,
  finalCodRemainingAmount = 0,
  onConfirm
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
          <W.div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
            <W.h2 className="text-sm font-bold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
              <FiCreditCard className="w-4 h-4" style={{ color: themeColors.button }} /> Payment Method
            </W.h2>
            <W.button onClick={handleClose} className="p-1 rounded-full" style={{ color: 'var(--text-secondary)' }}>
              <FiX className="w-4 h-4" />
            </W.button>
          </W.div>

          <W.div className="px-4 py-4">
            <W.div className={`grid gap-2.5 ${isCodAvailable && !onlineDisabled ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {!onlineDisabled && (<W.button
                type="button"
                onClick={() => setPaymentMethod('online')}
                className={`flex flex-col items-center gap-1 p-2.5 rounded-md border-2 transition-all min-h-[76px] justify-center ${
                  paymentMethod === 'online'
                    ? 'border-teal-200 bg-transparent'
                    : 'border-gray-200 dark:border-zinc-700 hover:border-gray-300 bg-transparent'
                }`}
              >
                <FiSmartphone className="w-5 h-5" style={{ color: paymentMethod === 'online' ? '#0F766E' : 'var(--text-secondary)' }} />
                <W.span className="text-[11px] font-bold" style={{ color: paymentMethod === 'online' ? '#0F766E' : 'var(--text-secondary)' }}>Online Payment</W.span>
                <W.span className="text-[9px] text-gray-400 leading-none">UPI/Card/NetBank</W.span>
                {paymentMethod === 'online' && (
                  <W.span className="text-[9px] font-bold text-[#0F766E] bg-teal-50 px-1.5 py-0.5 rounded-full mt-0.5">Selected ✓</W.span>
                )}
              </W.button>)}

              {isCodAvailable && (
                <W.button
                  type="button"
                  onClick={() => setPaymentMethod('pay_at_home')}
                  className={`flex flex-col items-center gap-1 p-2.5 rounded-md border-2 transition-all min-h-[76px] justify-center ${
                    paymentMethod === 'pay_at_home'
                      ? 'border-teal-200 bg-transparent'
                      : 'border-gray-200 dark:border-zinc-700 hover:border-gray-300 bg-transparent'
                  }`}
                >
                  <FiHome className="w-5 h-5" style={{ color: paymentMethod === 'pay_at_home' ? '#0F766E' : 'var(--text-secondary)' }} />
                  <W.span className="text-[11px] font-bold" style={{ color: paymentMethod === 'pay_at_home' ? '#0F766E' : 'var(--text-secondary)' }}>Pay At Home</W.span>
                  <W.span className="text-[9px] text-gray-400 leading-none">Pay after service</W.span>
                  {paymentMethod === 'pay_at_home' && (
                    <W.span className="text-[9px] font-bold text-[#0F766E] bg-teal-50 px-1.5 py-0.5 rounded-full mt-0.5">Selected ✓</W.span>
                  )}
                </W.button>
              )}
            </W.div>

            {!isCodAvailable && (
              <W.p className="mt-3 text-[10px] font-semibold text-gray-450 dark:text-gray-500 text-center">
                {onlineDisabled
                  ? "Pay At Home isn't available for this booking, and online payment isn't available for your account."
                  : "Pay At Home isn't available for this booking — please pay online."}
              </W.p>
            )}

            {isCodAvailable && paymentMethod === 'pay_at_home' && (
              <W.div className="mt-3 bg-teal-50/50 dark:bg-zinc-900/50 border border-teal-200 dark:border-zinc-800 rounded-lg p-3">
                <W.div className="flex items-start gap-2">
                  <FiInfo className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                  <W.div className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 space-y-1">
                    <W.p className="leading-relaxed">
                      {finalCodAdvanceAmount > 0 ? (
                        <W.span>
                          As per booking rules, an advance payment of <W.strong className="text-[#0F766E] font-extrabold">₹{finalCodAdvanceAmount}</W.strong> is required online to place this booking.
                        </W.span>
                      ) : (
                        <W.span>No advance payment is required for Pay At Home (COD).</W.span>
                      )}
                    </W.p>
                    <W.p className="text-[10px] text-gray-450 dark:text-gray-500 font-bold">
                      Remaining amount payable after service: <W.span className="text-gray-900 dark:text-gray-150">₹{finalCodRemainingAmount}</W.span>
                    </W.p>
                  </W.div>
                </W.div>
              </W.div>
            )}
          </W.div>

          {/* Keeps the button above the phone's gesture bar / navigation buttons. */}
          <W.div className="px-4" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }}>
            <W.button
              onClick={() => {
                handleClose();
                onConfirm();
              }}
              className="w-full py-2 sm:py-3 rounded-md text-xs sm:text-sm font-semibold text-white transition-colors"
              style={{ backgroundColor: themeColors.button }}
            >
              Find Partner
            </W.button>
          </W.div>
        </W.div>
      </W.div>
    </>
  );
};

export default PaymentMethodModal;
