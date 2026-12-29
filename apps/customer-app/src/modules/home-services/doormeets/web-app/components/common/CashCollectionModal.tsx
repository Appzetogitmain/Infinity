/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../web/elements';
import React, { useState, useEffect } from 'react';
import { FiX, FiPlus, FiTrash2, FiCreditCard, FiClock, FiCheck, FiPlusCircle } from '../../../web/icons';
import { toast } from '../../../web/toast';

/**
 * CashCollectionModal
 * A unified component for collecting cash payments with support for extra items/services.
 */
const CashCollectionModal = ({
  isOpen,
  onClose,
  booking,
  onConfirm,
  onInitiateOTP,
  loading
}) => {
  const [extraItems, setExtraItems] = useState([]);
  const [showOTPInput, setShowOTPInput] = useState(false);
  const [otp, setOtp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastInitiatedTotal, setLastInitiatedTotal] = useState(0);
  const [devOTP, setDevOTP] = useState('');

  const baseAmount = parseFloat(booking?.finalAmount) || parseFloat(booking?.price) || 0;
  const totalExtra = extraItems.reduce((sum, item) => {
    const price = parseFloat(item.price);
    const qty = parseFloat(item.qty);
    const itemTotal = (isNaN(price) ? 0 : price) * (isNaN(qty) ? 1 : qty);
    return sum + itemTotal;
  }, 0);
  const finalTotal = baseAmount + totalExtra;

  const isTotalChanged = showOTPInput && finalTotal !== lastInitiatedTotal;

  // Clear state only when switching to a different booking
  useEffect(() => {
    setExtraItems([]);
    setShowOTPInput(false);
    setOtp('');
    setSubmitting(false);
    setLastInitiatedTotal(0);
    setDevOTP('');
  }, [booking?._id, booking?.id]);

  const handleAddItem = () => {
    setExtraItems([...extraItems, { title: '', price: '', qty: 1 }]);
  };

  const handleUpdateItem = (index, field, value) => {
    const newItems = [...extraItems];
    newItems[index][field] = value;
    setExtraItems(newItems);
  };

  const handleRemoveItem = (index) => {
    setExtraItems(extraItems.filter((_, i) => i !== index));
  };

  const handleInitiate = async () => {
    // Validate extra items if any
    for (const item of extraItems) {
      if (!item.title?.trim()) {
        toast.error('Please provide a title for all extra items');
        return;
      }
      const price = parseFloat(item.price);
      if (isNaN(price) || price < 0) {
        toast.error(`Invalid price for "${item.title}"`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await onInitiateOTP(finalTotal, extraItems);
      setLastInitiatedTotal(finalTotal);
      setShowOTPInput(true);
      if (res?.otp) setDevOTP(res.otp);
      toast.success(showOTPInput ? 'OTP updated and sent' : 'OTP sent to customer');
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to send OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async () => {
    if (!otp || otp.length < 4) {
      toast.error('Please enter 4-digit OTP');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(finalTotal, extraItems, otp);
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to confirm payment');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <W.div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <W.div className="bg-white w-full max-w-md rounded-2xl overflow-hidden shadow-2xl animate-in slide-in-from-bottom-4 duration-300">
        {/* Header */}
        <W.div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
          <W.div>
            <W.h3 className="text-xl font-bold text-gray-900">Collect Cash</W.h3>
            <W.p className="text-xs text-gray-500 font-medium tracking-wide">CONFIRM PAYMENT WITH OTP</W.p>
          </W.div>
          <W.button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <FiX className="w-6 h-6 text-gray-400" />
          </W.button>
        </W.div>

        <W.div className="p-6 max-h-[70vh] overflow-y-auto">
          {/* Base Amount Section */}
          <W.div className="bg-blue-50/50 rounded-2xl p-5 mb-6 border border-blue-100/50">
            <W.div className="flex justify-between items-center mb-1">
              <W.span className="text-sm font-medium text-blue-800">Booking Amount</W.span>
              <W.span className="text-lg font-bold text-blue-900">₹{baseAmount.toLocaleString()}</W.span>
            </W.div>
            <W.p className="text-[11px] text-blue-600/80">Original service booking amount</W.p>
          </W.div>

          {/* Extra Items Section Removed */}

          {/* Final Summary */}
          <W.div className="bg-gray-900 rounded-2xl p-6 text-white shadow-xl shadow-gray-200 relative overflow-hidden group">
            <W.div className="absolute top-0 right-0 p-4 opacity-10 group-hover:scale-110 transition-transform">
              <FiCreditCard className="w-16 h-16" />
            </W.div>
            <W.div className="relative z-10">
              <W.div className="flex justify-between items-center mb-4 text-gray-400/80 text-xs font-bold uppercase tracking-widest">
                <W.span>Payment Summary</W.span>
                <W.span>Total Due</W.span>
              </W.div>
              <W.div className="flex justify-between items-end">
                <W.div>
                  <W.p className="text-3xl font-black tracking-tight">₹{finalTotal.toLocaleString()}</W.p>
                  <W.p className="text-[10px] text-gray-400 mt-1 uppercase">Inclusive of all extra services</W.p>
                </W.div>
                <W.div className="text-right">
                  <W.div className="px-2 py-1 bg-green-500/20 text-green-400 text-[10px] font-bold rounded-lg border border-green-500/30">
                    CASH PAYMENT
                  </W.div>
                </W.div>
              </W.div>
            </W.div>
          </W.div>
        </W.div>

        {/* Footer Actions */}
        <W.div className="p-6 bg-gray-50/50 border-t border-gray-100">
          {!showOTPInput ? (
            <W.button
              onClick={handleInitiate}
              disabled={submitting || loading}
              className="w-full py-4 rounded-xl font-bold text-white flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 hover:brightness-105"
              style={{
                background: 'linear-gradient(135deg, #3B82F6, #2563EB)',
                boxShadow: '0 8px 16px -4px rgba(59, 130, 246, 0.4)',
              }}
            >
              {submitting ? 'Initiating...' : 'Send OTP to Customer'}
              <FiArrowRight className="w-5 h-5" />
            </W.button>
          ) : (
            <W.div className="space-y-4 animate-in fade-in zoom-in duration-300">
              <W.div className="text-center">
                <W.p className="text-sm font-semibold text-gray-700 mb-2">Enter Verification OTP</W.p>
                <W.div className="flex justify-center">
                  <W.input
                    type="text"
                    maxLength={4}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="0000"
                    className="w-40 text-center text-3xl font-black tracking-[0.5em] py-3 bg-white border-2 border-blue-100 rounded-2xl focus:border-blue-500 focus:outline-none shadow-inner"
                  />
                </W.div>
              </W.div>
              <W.button
                onClick={handleConfirm}
                disabled={submitting || loading || otp.length < 4}
                className="w-full py-4 rounded-xl font-bold text-white flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 hover:brightness-105"
                style={{
                  background: 'linear-gradient(135deg, #10B981, #059669)',
                  boxShadow: '0 8px 16px -4px rgba(16, 185, 129, 0.4)',
                }}
              >
                {submitting ? 'Confirming...' : 'Verify & Record Payment'}
                <FiCheck className="w-5 h-5" />
              </W.button>
              <W.p className="text-[10px] text-gray-400 text-center italic">
                By clicking confirm, you verify that you have received ₹{finalTotal.toLocaleString()} in cash.
              </W.p>
              {devOTP && (
                <W.div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-center">
                  <W.p className="text-[10px] text-amber-600 font-bold uppercase tracking-wider mb-1">Development Mode OTP</W.p>
                  <W.p className="text-xl font-black text-amber-700 tracking-widest">{devOTP}</W.p>
                </W.div>
              )}
            </W.div>
          )}

          {showOTPInput && isTotalChanged && (
            <W.div className="mt-4 animate-in slide-in-from-top-2">
              <W.button
                onClick={handleInitiate}
                disabled={submitting || loading}
                className="w-full py-3 rounded-xl font-bold text-blue-600 bg-blue-50 border border-blue-100 flex items-center justify-center gap-2 hover:bg-blue-100 transition-all"
              >
                {submitting ? 'Updating...' : 'Update Total & Resend OTP'}
                <FiClock className="w-4 h-4" />
              </W.button>
              <W.p className="text-[10px] text-blue-500 text-center mt-2 italic">
                Total amount changed. You need to resend OTP to confirm current total.
              </W.p>
            </W.div>
          )}
        </W.div>
      </W.div>
    </W.div>
  );
};

// Internal icon for button
const FiArrowRight = ({ className }) => (
  <W.svg className={className} stroke="currentColor" fill="none" strokeWidth="2" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" height="1em" width="1em" xmlns="http://www.w3.org/2000/svg">
    <W.line x1="5" y1="12" x2="19" y2="12"></W.line>
    <W.polyline points="12 5 19 12 12 19"></W.polyline>
  </W.svg>
);

export default CashCollectionModal;
