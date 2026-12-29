/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useLocation } from '../../../../../web/router';
import { toast } from '../../../../../web/toast';
import { themeColors } from '../../../../theme';
import { FiCheckCircle, FiMapPin, FiClock, FiCalendar, FiPackage, FiHome, FiArrowRight, FiLoader, FiArrowLeft, FiBell, FiXCircle } from '../../../../../web/icons';
import { bookingService } from '../../../../services/bookingService';
import { userAuthService } from '../../../../services/authService';
import NotificationBell from '../../components/common/NotificationBell';
import ConfirmDialog from '../../../../components/common/ConfirmDialog';
import { FaRupeeSign } from '../../../../../web/icons';

// Inline Searching Animation Component
const SearchingAnimation = () => {
  const [dots, setDots] = useState('.');

  useEffect(() => {
    const interval = setInterval(() => {
      setDots(prev => prev.length >= 3 ? '.' : prev + '.');
    }, 500);
    return () => clearInterval(interval);
  }, []);

  return (
    <W.div className="flex flex-col items-center justify-center py-8 px-6 relative">
      {/* Map-like Background (Subtle) */}
      <W.div className="absolute inset-0 opacity-5 pointer-events-none">
        <W.div className="w-full h-full" style={{
          backgroundImage: 'radial-gradient(#000 1px, transparent 1px)',
          backgroundSize: '20px 20px'
        }}></W.div>
      </W.div>

      {/* Central Radar Animation */}
      <W.div className="relative w-48 h-48 flex items-center justify-center mb-6">
        {/* Outer Ripples */}
        <W.div className="absolute inset-0 rounded-full border-2 opacity-20 animate-ping"
          style={{ borderColor: themeColors.brand.teal, animationDuration: '3s' }}></W.div>
        <W.div className="absolute inset-4 rounded-full border opacity-40 animate-ping"
          style={{ borderColor: themeColors.brand.teal, animationDuration: '3s', animationDelay: '0.6s' }}></W.div>

        {/* Rotating Scanner Gradient */}
        <W.div className="absolute inset-0 rounded-full animate-spin opacity-30"
          style={{
            background: `conic-gradient(transparent 180deg, ${themeColors.brand.teal})`,
            animationDuration: '4s'
          }}></W.div>

        {/* Center Core */}
        <W.div className="relative z-10 w-20 h-20 bg-white rounded-full shadow-lg flex items-center justify-center p-1">
          <W.div className="w-full h-full rounded-full flex items-center justify-center relative overflow-hidden"
            style={{ background: `linear-gradient(135deg, ${themeColors.brand.teal}15, ${themeColors.brand.teal}05)` }}>
            <W.div className="w-3 h-3 rounded-full shadow-lg animate-pulse"
              style={{ backgroundColor: themeColors.brand.teal }}></W.div>
            <W.div className="absolute w-full h-full animate-pulse opacity-30 rounded-full"
              style={{ backgroundColor: themeColors.brand.teal }}></W.div>
          </W.div>
        </W.div>

        {/* Floating Dots Animation */}
        <W.div className="absolute top-8 right-8 w-2 h-2 rounded-full animate-bounce opacity-50" style={{ backgroundColor: themeColors.brand.orange, animationDelay: '0.2s' }}></W.div>
        <W.div className="absolute bottom-6 left-6 w-2 h-2 rounded-full animate-bounce opacity-50" style={{ backgroundColor: themeColors.brand.yellow, animationDelay: '1.5s' }}></W.div>
      </W.div>

      {/* Status Text */}
      <W.div className="text-center relative z-20">
        <W.h3 className="text-lg font-bold text-gray-900 mb-2">Searching nearby experts</W.h3>
        <W.p className="text-gray-500 text-sm max-w-[240px] mx-auto leading-relaxed">
          Searching within 10km radius{dots}
        </W.p>
      </W.div>

      {/* Bottom Pill */}
      <W.div className="mt-4">
        <W.div className="px-4 py-1.5 bg-gray-50 rounded-full border border-gray-100 text-xs font-medium text-gray-400">
          Process runs in background
        </W.div>
      </W.div>
    </W.div>
  );
};

const BookingConfirmation = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(!location.state?.noVendorsFound); // Respect passed state
  const [confirmDialog, setConfirmDialog] = useState(false);
  const [showArrivalTime, setShowArrivalTime] = useState(true);

  useEffect(() => {
    userAuthService.getCheckoutData()
      .then((response) => setShowArrivalTime(response?.settings?.showArrivalTime ?? true))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const loadBooking = async () => {
      try {
        setLoading(true);
        const response = await bookingService.getById(id);
        if (response.success) {
          const data = { ...response.data };
          // Calculate notional display values for plan_benefit
          if (data.paymentMethod === 'plan_benefit') {
            if (!data.tax) data.tax = (data.basePrice || 0) * 0.18;
            if (!data.visitingCharges && !data.visitationFee) data.visitingCharges = 49;
          }
          setBooking(data);

          // Check if vendor is already assigned
          const currentStatus = data.status?.toLowerCase();
          if (data.vendorId || (currentStatus !== 'requested' && currentStatus !== 'searching')) {
            setIsSearching(false);
          }
        } else {
          toast.error(response.message || 'Booking not found');
          navigate('/user/my-bookings');
        }
      } catch (error) {
        toast.error('Failed to load booking details');
        navigate('/user/my-bookings');
      } finally {
        setLoading(false);
      }
    };

    if (id) {
      loadBooking();
    }
  }, [id, navigate]);

  // Poll for vendor acceptance
  useEffect(() => {
    if (!isSearching || !id) return;

    const pollInterval = setInterval(async () => {
      try {
        const response = await bookingService.getById(id);
        if (response.success) {
          const updatedBooking = { ...response.data };

          // Calculate notional display values for plan_benefit
          if (updatedBooking.paymentMethod === 'plan_benefit') {
            if (!updatedBooking.tax) updatedBooking.tax = (updatedBooking.basePrice || 0) * 0.18;
            if (!updatedBooking.visitingCharges && !updatedBooking.visitationFee) updatedBooking.visitingCharges = 49;
          }

          setBooking(updatedBooking);
          // If vendor accepted or status changed
          const currentStatus = updatedBooking.status?.toLowerCase();
          if (updatedBooking.vendorId || (currentStatus !== 'requested' && currentStatus !== 'searching')) {
            setIsSearching(false);
            clearInterval(pollInterval);
          }
        }
      } catch (error) {
        console.error('Polling error:', error);
      }
    }, 5000); // Poll every 5 seconds

    return () => clearInterval(pollInterval);
  }, [isSearching, id]);

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  };

  const getAddressString = (address) => {
    if (typeof address === 'string') return address;
    if (address && typeof address === 'object') {
      return `${address.addressLine1 || ''}${address.addressLine2 ? `, ${address.addressLine2}` : ''}, ${address.city || ''}, ${address.state || ''} - ${address.pincode || ''}`;
    }
    return 'N/A';
  };

  if (loading) {
    return (
      <W.div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <W.div className="text-center">
          <FiLoader className="w-12 h-12 text-gray-400 animate-spin mx-auto mb-4" />
          <W.p className="text-gray-500">Loading booking details...</W.p>
        </W.div>
      </W.div>
    );
  }

  if (!booking) {
    return (
      <W.div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <W.div className="text-center">
          <W.p className="text-gray-500">Booking not found</W.p>
          <W.button
            onClick={() => navigate('/user/my-bookings')}
            className="mt-4 px-4 py-2 rounded-lg text-white"
            style={{ backgroundColor: themeColors.button }}
          >
            Go to My Bookings
          </W.button>
        </W.div>
      </W.div>
    );
  }

  const handleViewDetails = () => {
    navigate(`/user/booking/${booking._id || booking.id}`);
  };

  const handleGoHome = () => {
    navigate('/user', { replace: true });
  };

  const handleCancelBooking = async () => {
    try {
      setLoading(true);
      await bookingService.cancel(booking._id || booking.id, { reason: 'Cancelled during uncertain partner search' });
      toast.success('Booking cancelled successfully');
      navigate('/user/home');
    } catch (error) {
      console.error(error);
      toast.error('Failed to cancel booking');
      setLoading(false);
    }
  };

  return (
    <W.div className="min-h-screen pb-20 relative bg-white">
      {/* Refined Premium Background */}
      <W.div className="fixed inset-0 z-0 pointer-events-none">
        <W.div className="absolute inset-0"
          style={{
            background: 'radial-gradient(circle at top, #FFFFFF 0%, #F8F9FA 100%)'
          }}
        />
        {/* Elegant Dot Grid Pattern */}
        <W.div className="absolute inset-0 opacity-[0.02]"
          style={{
            backgroundImage: `radial-gradient(${themeColors?.brand?.teal || '#0F766E'} 0.8px, transparent 0.8px)`,
            backgroundSize: '32px 32px'
          }}
        />
      </W.div>

      <W.div className="relative z-10">
        {/* Modern Glassmorphism Header */}
        <W.header className="sticky top-0 z-40 backdrop-blur-xl bg-white/40 border-b border-black/[0.03] px-4 py-4 flex items-center justify-between">
          <W.div className="flex items-center gap-3">
            <W.button
              onClick={() => navigate(-1)}
              className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm border border-black/[0.02]"
            >
              <FiArrowLeft className="w-5 h-5 text-gray-800" />
            </W.button>
            <W.h1 className="text-xl font-extrabold text-gray-900 tracking-tight">Booking Sent</W.h1>
          </W.div>
          <NotificationBell />
        </W.header>

        <W.main className="px-4 py-6">
          {/* Instant booking arrival promise — driven by admin's instantBookingWindowHours
              ("Booking Buffer") value baked into this exact booking's timeSlot.end at checkout,
              gated by the admin's showArrivalTime toggle (InstantBookingSettings). */}
          {booking?.bookingType === 'instant' && showArrivalTime && booking?.timeSlot?.end && (
            <W.div className="flex items-center gap-2 bg-yellow-50 border border-yellow-100 rounded-xl px-4 py-3 mb-4">
              <W.span className="text-yellow-500 text-lg">⚡</W.span>
              <W.p className="text-sm font-semibold text-yellow-700">
                Your professional will arrive within {booking.timeSlot.end}
              </W.p>
            </W.div>
          )}

          {/* Searching Animation - Show at top when searching for vendor */}
          {isSearching && (
            <W.div className="bg-white rounded-2xl shadow-md border border-gray-100 mb-4 overflow-hidden">
              <SearchingAnimation />
            </W.div>
          )}

          {/* Success Icon - Show when confirmed */}
          {!isSearching && ['confirmed', 'assigned', 'journey_started', 'work_in_progress', 'visited', 'work_done', 'completed'].includes(booking?.status?.toLowerCase()) && (
            <W.div className="flex flex-col items-center justify-center mb-6">
              <W.div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mb-4">
                <FiCheckCircle className="w-12 h-12 text-green-600" />
              </W.div>
              <W.h1 className="text-2xl font-bold text-black mb-2">Booking Confirmed!</W.h1>
              <W.p className="text-sm text-gray-600 text-center">
                Your booking has been confirmed. We'll send you updates via SMS.
              </W.p>
            </W.div>
          )}

          {/* Request Sent Icon - Show when status is requested but searching animation is stopped */}
          {!isSearching && booking?.status?.toLowerCase() === 'requested' && (
            <W.div className="flex flex-col items-center justify-center mb-6">
              <W.div className="w-20 h-20 rounded-full bg-amber-50 flex items-center justify-center mb-4 border border-amber-100 shadow-sm">
                <FiBell className="w-10 h-10 text-amber-500 animate-pulse" />
              </W.div>
              <W.h1 className="text-2xl font-black text-gray-900 mb-2 italic tracking-tight">REQUEST SENT!</W.h1>
              <W.p className="text-sm text-gray-500 text-center max-w-[260px] font-medium leading-relaxed">
                Your request has been broadcasted to all nearby experts. We'll notify you the moment someone accepts.
              </W.p>
            </W.div>
          )}

          {/* Failure Icon - Show when expired/cancelled/rejected */}
          {!isSearching && ['expired', 'cancelled', 'rejected', 'failed', 'timeout'].includes(booking?.status?.toLowerCase()) && (
            <W.div className="flex flex-col items-center justify-center mb-6">
              <W.div className="w-20 h-20 rounded-full bg-red-100 flex items-center justify-center mb-4">
                <FiXCircle className="w-12 h-12 text-red-600" />
              </W.div>
              <W.h1 className="text-2xl font-bold text-gray-900 mb-2">No Expert Found</W.h1>
              <W.p className="text-sm text-gray-500 text-center max-w-[260px] mb-6">
                We couldn't find a nearby expert for your request at this moment.
              </W.p>
              <W.button
                onClick={() => navigate('/')}
                className="px-8 py-3 bg-teal-600 text-white rounded-xl font-bold shadow-lg shadow-teal-600/20 active:scale-95 transition-all flex items-center gap-2"
              >
                <FiArrowRight className="w-5 h-5" />
                Search Again
              </W.button>
            </W.div>
          )}

          {/* Booking ID Card */}
          <W.div className="bg-white rounded-2xl shadow-md border border-gray-100 p-4 mb-4">
            <W.div className="flex items-center justify-between">
              <W.div>
                <W.p className="text-xs text-gray-500 mb-1">Booking ID</W.p>
                <W.p className="text-base font-bold text-black">{booking.bookingNumber || booking._id || booking.id}</W.p>
              </W.div>
              <W.div className={`px-3 py-1.5 rounded-full ${(isSearching || booking?.status?.toLowerCase() === 'requested')
                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                : 'bg-green-50 text-green-700 border border-green-200'
                }`}>
                <W.span className="text-sm font-semibold">
                  {isSearching ? 'Finding Partner...' : (booking?.status?.toLowerCase() === 'requested' ? 'Request Sent' : 'Confirmed')}
                </W.span>
              </W.div>
            </W.div>
          </W.div>

          {/* Service Details Card */}
          <W.div className="bg-white rounded-2xl shadow-md border border-gray-100 p-4 mb-4">
            <W.h3 className="text-base font-bold text-black mb-3">Service Details</W.h3>
            <W.div className="space-y-3">
              <W.div className="flex items-start gap-3">
                <W.div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: 'rgba(0, 166, 166, 0.1)' }}>
                  <FiMapPin className="w-4 h-4" style={{ color: themeColors.button }} />
                </W.div>
                <W.div className="flex-1">
                  <W.p className="text-xs text-gray-500 mb-1">Service Address</W.p>
                  <W.p className="text-sm text-gray-700">{getAddressString(booking.address)}</W.p>
                </W.div>
              </W.div>
              <W.div className="flex items-start gap-3">
                <W.div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: 'rgba(0, 166, 166, 0.1)' }}>
                  <FiCalendar className="w-4 h-4" style={{ color: themeColors.button }} />
                </W.div>
                <W.div className="flex-1">
                  <W.p className="text-xs text-gray-500 mb-1">Date & Time</W.p>
                  <W.p className="text-sm text-gray-700">
                    {formatDate(booking.scheduledDate)} • {booking.scheduledTime || booking.timeSlot?.start || 'N/A'}
                  </W.p>
                </W.div>
              </W.div>
            </W.div>
          </W.div>

          {/* Service Summary Card */}
          <W.div className="bg-white rounded-2xl shadow-md border border-gray-100 p-4 mb-4">
            <W.h3 className="text-base font-bold text-black mb-4">Order Summary</W.h3>
            <W.div className="space-y-3">
              {/* Service Category */}
              <W.div className="flex items-center gap-3">
                <W.div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 overflow-hidden"
                  style={{ backgroundColor: 'rgba(0, 166, 166, 0.1)' }}>
                  {booking.categoryIcon ? (
                    <W.img src={booking.categoryIcon} alt="" className="w-5 h-5 object-contain" />
                  ) : (
                    <FiPackage className="w-4 h-4" style={{ color: themeColors.button }} />
                  )}
                </W.div>
                <W.div>
                  <W.p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Service Category</W.p>
                  <W.p className="text-sm font-bold text-gray-800">{booking.serviceCategory || booking.serviceName || 'Service'}</W.p>
                </W.div>
              </W.div>

              {/* Brand */}
              {(() => {
                const brandName = booking.brandName || booking.bookedItems?.[0]?.brandName;
                const brandIcon = booking.brandIcon || booking.bookedItems?.[0]?.brandIcon;
                if (!brandName) return null;
                return (
                  <W.div className="flex items-center gap-3 pt-3 border-t border-dashed border-gray-100">
                    <W.div className="w-9 h-9 rounded-xl bg-slate-50 flex items-center justify-center shrink-0 border border-slate-100 overflow-hidden">
                      {brandIcon ? (
                        <W.img src={brandIcon} alt={brandName} className="w-6 h-6 object-contain" />
                      ) : (
                        <W.span className="text-base font-black text-slate-400">{brandName.charAt(0)}</W.span>
                      )}
                    </W.div>
                    <W.div>
                      <W.p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Brand</W.p>
                      <W.p className="text-sm font-bold text-gray-800">{brandName}</W.p>
                    </W.div>
                  </W.div>
                );
              })()}

              {/* Service Cards */}
              {booking.bookedItems && booking.bookedItems.length > 0 ? (
                <W.div className="pt-3 border-t border-dashed border-gray-100 space-y-2">
                  <W.p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Services Booked</W.p>
                  {booking.bookedItems.map((item, idx) => {
                    const itemVariants = Array.isArray(item.selectedVariants) ? item.selectedVariants : [];
                    return (
                      <W.div key={idx} className="flex justify-between items-start bg-gray-50 rounded-xl p-3">
                        <W.div className="flex-1 min-w-0">
                          <W.div className="flex items-center gap-2">
                            <W.span className="text-xs font-bold px-1.5 py-0.5 rounded border"
                              style={{ color: themeColors.button, backgroundColor: 'rgba(0,166,166,0.08)', borderColor: 'rgba(0,166,166,0.2)' }}>
                              ×{item.quantity}
                            </W.span>
                            <W.span className="text-sm font-semibold text-gray-900 truncate">{item.card?.title || 'Service'}</W.span>
                          </W.div>
                          {/* card.subtitle is the parent service's generic description — for a
                              customized/variant selection it never names which specific option
                              (e.g. "Double Battery") was actually picked; selectedVariants does. */}
                          {itemVariants.length > 0 ? (
                            <W.div className="mt-1 ml-8 space-y-0.5">
                              {itemVariants.map((v, vi) => (
                                <W.div key={vi} className="flex items-center gap-1.5 text-xs text-gray-400">
                                  <W.span className="w-1 h-1 rounded-full shrink-0" style={{ backgroundColor: themeColors.button }} />
                                  <W.span className="truncate">{v.title || 'Selected option'}</W.span>
                                  {Number(v.quantity) > 1 && <W.span className="font-semibold shrink-0">×{v.quantity}</W.span>}
                                </W.div>
                              ))}
                            </W.div>
                          ) : (
                            item.card?.subtitle && <W.p className="text-xs text-gray-400 mt-0.5 ml-8 line-clamp-1">{item.card.subtitle}</W.p>
                          )}
                          {item.card?.duration && <W.p className="text-xs text-gray-400 mt-0.5 ml-8">⏱ {item.card.duration}</W.p>}
                        </W.div>
                        <W.span className="text-sm font-bold text-gray-900 ml-3 shrink-0">₹{((item.card?.price || 0) * (item.quantity || 1)).toLocaleString('en-IN')}</W.span>
                      </W.div>
                    );
                  })}
                </W.div>
              ) : null}
            </W.div>
          </W.div>

          {/* Payment Summary - Professional Card */}
          <W.div className="bg-white border-2 border-slate-100 rounded-2xl p-5 mb-6 shadow-sm overflow-hidden relative">
            <W.div className="absolute top-0 left-0 right-0 h-1" style={{ background: themeColors.gradient || themeColors.button }}></W.div>

            <W.div className="flex items-center gap-2 mb-4">
              <W.div className={`p-2 rounded-lg ${booking.paymentMethod === 'plan_benefit' ? 'bg-amber-100' : 'bg-slate-100'}`}>
                {booking.paymentMethod === 'plan_benefit' ? (
                  <FiPackage className="w-5 h-5 text-amber-600" />
                ) : (
                  <FaRupeeSign className="w-5 h-5 text-slate-600" />
                )}
              </W.div>
              <W.h3 className="text-lg font-bold text-slate-900">Payment Summary</W.h3>
            </W.div>

            <W.div className="space-y-3">
              {/* Base Price */}
              <W.div className="flex justify-between items-center text-sm">
                <W.span className="text-slate-600">Base Price</W.span>
                {booking.paymentMethod === 'plan_benefit' ? (
                  <W.div className="flex items-center gap-2">
                    <W.span className="line-through text-slate-400 text-xs">₹{(booking.basePrice || 0).toLocaleString('en-IN')}</W.span>
                    <W.span className="text-emerald-600 font-bold text-xs bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">FREE ✓</W.span>
                  </W.div>
                ) : (
                  <W.span className="font-medium text-slate-900">₹{(booking.basePrice || 0).toLocaleString('en-IN')}</W.span>
                )}
              </W.div>

              {/* Discount */}
              {booking.paymentMethod !== 'plan_benefit' && booking.discount > 0 && (
                <W.div className="flex justify-between items-center text-sm">
                  <W.span className="text-green-600 font-medium">Discount</W.span>
                  <W.span className="font-medium text-green-600">-₹{booking.discount.toLocaleString('en-IN')}</W.span>
                </W.div>
              )}

              {/* Tax block removed since GST is included in base price */}

              {/* Convenience Fee block removed per user request */}

              {/* Total */}
              <W.div className="border-t border-slate-200 pt-4 mt-2">
                <W.div className="flex justify-between items-center">
                  <W.span className="text-base font-bold text-slate-900">Total Paid</W.span>
                  <W.span className="text-xl font-black text-slate-900">
                    ₹{(booking.paymentMethod === 'plan_benefit' ? 0 : (booking.finalAmount || booking.totalAmount || 0)).toLocaleString('en-IN')}
                  </W.span>
                </W.div>
              </W.div>
            </W.div>

            {/* Payment Success Badge */}
            {(booking.paymentId || booking.paymentMethod === 'plan_benefit') && (
              <W.div className={`mt-4 pt-3 border-t border-dashed ${booking.paymentMethod === 'plan_benefit' ? 'border-amber-200' : 'border-slate-200'}`}>
                <W.div className={`flex items-center gap-2 border rounded-lg p-3 ${booking.paymentMethod === 'plan_benefit' ? 'bg-amber-50 border-amber-100' : 'bg-green-50 border-green-200'}`}>
                  <FiCheckCircle className={`w-5 h-5 shrink-0 ${booking.paymentMethod === 'plan_benefit' ? 'text-amber-600' : 'text-green-600'}`} />
                  <W.div>
                    <W.p className={`text-sm font-bold ${booking.paymentMethod === 'plan_benefit' ? 'text-amber-700' : 'text-green-700'}`}>
                      {booking.paymentMethod === 'plan_benefit' ? 'Membership Benefit Applied' : 'Payment Successful'}
                    </W.p>
                    {booking.paymentId && <W.p className="text-xs text-green-600">ID: {booking.paymentId}</W.p>}
                  </W.div>
                </W.div>
              </W.div>
            )}
          </W.div>

          {/* Action Buttons */}
          <W.div className="space-y-3">
            {isSearching && (
              <W.button
                onClick={() => setConfirmDialog(true)}
                className="w-full py-3 rounded-lg text-base font-semibold bg-red-50 text-red-600 border border-red-100 hover:bg-red-100 transition-all mb-4"
              >
                Cancel Booking Request
              </W.button>
            )}

            <W.button
              onClick={handleViewDetails}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-lg text-base font-semibold text-white transition-all"
              style={{ backgroundColor: themeColors.button }}
            >
              View Full Details
              <FiArrowRight className="w-5 h-5" />
            </W.button>
            <W.button
              onClick={handleGoHome}
              className="w-full py-3 rounded-lg text-base font-semibold bg-white border-2 border-gray-300 text-gray-700 hover:bg-gray-50 transition-all"
            >
              Back to Home
            </W.button>
          </W.div>
        </W.main>
      </W.div>

      <ConfirmDialog
        isOpen={confirmDialog}
        onClose={() => setConfirmDialog(false)}
        onConfirm={handleCancelBooking}
        title="Cancel Booking Request"
        message="Are you sure you want to cancel this booking search?"
        confirmLabel="Yes, Cancel"
        cancelLabel="No, Keep It"
        type="danger"
      />
    </W.div>
  );
};

export default BookingConfirmation;
