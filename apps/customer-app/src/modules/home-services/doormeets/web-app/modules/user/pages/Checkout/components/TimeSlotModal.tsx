/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../../web/elements';
import { document } from '../../../../../../web/dom';
import React, { useState, useEffect } from 'react';
import { FiArrowLeft, FiX } from '../../../../../../web/icons';
import { themeColors } from '../../../../../theme';

const TimeSlotModal = ({
  isOpen,
  onClose,
  selectedDate,
  selectedTime,
  onDateSelect,
  onTimeSelect,
  onSave,
  getDates,
  getTimeSlots,
  formatDate,
  isDateSelected,
  isTimeSelected,
  instantBookingWindowHours = 4,
  loadingSlots = false,
  noVendorsInArea = false,
  zoneSlotBlockDays = 0,
  zoneSlotNotice = null,
  bookingType = 'scheduled',
  setBookingType,
  isInstantBookingEnabled = true,
  instantBookingMarkup = 99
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
      {/* Backdrop */}
      <W.div
        className={`fixed inset-0 bg-black/50 z-50 transition-opacity ${isClosing ? 'opacity-0' : 'opacity-100'
          }`}
        onClick={handleClose}
      />

      {/* Modal Container */}
      <W.div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Modal */}
        <W.div
          className={`rounded-md w-full max-w-xl shadow-2xl transition-all duration-300 ${isClosing ? 'scale-95 opacity-0' : 'scale-100 opacity-100'
            }`}
          style={{
            backgroundColor: 'var(--card-bg)',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <W.div className="sticky top-0 border-b px-4 py-3 z-10 shrink-0" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
            <W.div className="flex items-center justify-between">
              <W.div className="flex items-center gap-3">
                <W.button
                  onClick={handleClose}
                  className="p-1 rounded-full transition-colors"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <FiArrowLeft className="w-5 h-5" />
                </W.button>
                <W.h1 className="text-xl font-normal" style={{ color: 'var(--text-primary)' }}>Select Time Slot</W.h1>
              </W.div>
              <W.button
                onClick={handleClose}
                className="p-2 rounded-full transition-colors"
                style={{ color: 'var(--text-primary)' }}
              >
                <FiX className="w-5 h-5" />
              </W.button>
            </W.div>
          </W.div>

          {/* Content - Scrollable */}
          <W.div
            className="px-4 py-4 overflow-y-auto flex-1"
            style={{
              WebkitOverflowScrolling: 'touch',
              overscrollBehavior: 'contain'
            }}
          >
            <W.h2 className="text-xl font-normal mb-4" style={{ color: 'var(--text-primary)' }}>When should the professional arrive?</W.h2>

            {/* Selection Options */}
            <W.div className="space-y-3 mb-6">
              {/* Instant Option */}
              {isInstantBookingEnabled && (
                <W.label className="flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all"
                  style={{
                    backgroundColor: bookingType === 'instant' ? 'rgba(0, 166, 166, 0.05)' : 'var(--card-bg)',
                    borderColor: bookingType === 'instant' ? themeColors.button : 'var(--border)'
                  }}
                >
                  <W.input
                    type="radio"
                    name="booking-type-selection"
                    checked={bookingType === 'instant'}
                    onChange={() => {
                      setBookingType('instant');
                      onTimeSelect('ASAP');
                      onDateSelect(new Date());
                    }}
                    className="mt-1 w-4 h-4 accent-indigo-650 shrink-0"
                  />
                  <W.div className="flex-1 min-w-0">
                    <W.span className="text-sm font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                      ⚡ Instant
                    </W.span>
                    <W.p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      Within {instantBookingWindowHours} hour{instantBookingWindowHours === 1 ? '' : 's'} {instantBookingMarkup > 0 ? `(+₹${instantBookingMarkup})` : ''}
                    </W.p>
                  </W.div>
                </W.label>
              )}

              {/* Schedule for Later Option */}
              <W.label className="flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all"
                style={{
                  backgroundColor: bookingType === 'scheduled' ? 'rgba(0, 166, 166, 0.05)' : 'var(--card-bg)',
                  borderColor: bookingType === 'scheduled' ? themeColors.button : 'var(--border)'
                }}
              >
                <W.input
                  type="radio"
                  name="booking-type-selection"
                  checked={bookingType === 'scheduled'}
                  onChange={() => {
                    setBookingType('scheduled');
                    onTimeSelect(null);
                    onDateSelect(new Date());
                  }}
                  className="mt-1 w-4 h-4 accent-indigo-650 shrink-0"
                />
                <W.div className="flex-1 min-w-0">
                  <W.span className="text-sm font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                    📅 Schedule for later
                  </W.span>
                  <W.p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Select your preferred day & time
                  </W.p>
                </W.div>
              </W.label>
            </W.div>

            {bookingType === 'scheduled' && (
              <>
                <W.p className="text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>
                  Bookings need {instantBookingWindowHours}+ hours of notice, counted within our working hours
                </W.p>

            {/* Date Selection */}
            <W.div className="flex overflow-x-auto flex-nowrap gap-2 pb-2 mb-4 scrollbar-none" style={{ WebkitOverflowScrolling: 'touch' }}>
              {getDates().map((date, index) => {
                const { day, date: dateNum } = formatDate(date);
                const isSelected = isDateSelected(date);
                return (
                  <W.button
                    key={index}
                    onClick={() => onDateSelect(date)}
                    className="shrink-0 px-4 py-1.5 rounded-md border-2 transition-all"
                    style={isSelected ? {
                      backgroundColor: `${themeColors.brand.teal}1A`,
                      borderColor: themeColors.button,
                      color: themeColors.button
                    } : {
                      backgroundColor: 'var(--card-bg)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)'
                    }}
                  >
                    <W.div className="flex flex-col items-center">
                      <W.span className="text-xs font-normal mb-1">{day}</W.span>
                      <W.span className="text-base font-normal">{dateNum}</W.span>
                    </W.div>
                  </W.button>
                );
              })}
            </W.div>

            {/* Payment Information */}
            <W.div className="flex items-center gap-2 mb-4 px-2">
              <W.div className="w-4 h-4 rounded border flex items-center justify-center shrink-0" style={{ borderColor: 'var(--border)' }}>
                <W.div className="w-2 h-2 rounded" style={{ backgroundColor: 'var(--text-muted)' }}></W.div>
              </W.div>
              <W.p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Online payment only for selected date</W.p>
            </W.div>

            {/* Time Selection */}
            <W.div className="mb-4">
              <W.div className="flex items-center justify-between mb-3">
                <W.h3 className="text-base font-normal" style={{ color: 'var(--text-primary)' }}>Select start time of service</W.h3>
                {loadingSlots && (
                  <W.span className="text-xs" style={{ color: 'var(--text-muted)' }}>Checking availability…</W.span>
                )}
              </W.div>

              {/* Nobody covers this service here at all — a different time would not help. */}
              {noVendorsInArea && (
                <W.div className="mb-3 p-3 rounded-md border text-xs" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                  We don&apos;t have any professionals covering this service at your address yet.
                  You can still book — our team will arrange someone and confirm with you.
                </W.div>
              )}

              {/* Some slots on this date are closed by the zone's blocked-slot setting: say why and until when. */}
              {!noVendorsInArea && !getTimeSlots().every(s => s.isUnavailable) && getTimeSlots().some(s => s.blockedByAdmin) && (
                <W.div className="mb-3 p-3 rounded-md border text-xs" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                  {zoneSlotNotice?.message || 'Some time slots are not available right now.'}
                  {zoneSlotNotice?.reopensAt ? ` Bookings open again on ${new Date(zoneSlotNotice.reopensAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}.` : ''}
                </W.div>
              )}

              {/* Slots exist for this date, but every one of them is fully booked. */}
              {!noVendorsInArea && getTimeSlots().length > 0 && getTimeSlots().every(s => s.isUnavailable) && (
                <W.div className="mb-3 p-3 rounded-md border text-xs" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                  {zoneSlotBlockDays > 0
                    ? (() => {
                      const opens = zoneSlotNotice?.reopensAt
                        ? ` Bookings open again on ${new Date(zoneSlotNotice.reopensAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}.`
                        : (zoneSlotNotice?.reopensOn ? ` Bookings open again from ${zoneSlotNotice.reopensOn.split('-').reverse().join('/')}.` : '');
                      return zoneSlotNotice?.message
                        ? `${zoneSlotNotice.message}${opens}`
                        : `All time slots in this zone are marked booked for now.${opens} Please pick another day.`;
                    })()
                    : 'All time slots are fully booked on this date. Please pick another day.'}
                </W.div>
              )}

              {getTimeSlots().length === 0 ? (
                <W.div className="text-center py-8 rounded-md border-2 border-dashed" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)' }}>
                  <W.p className="font-normal mb-1" style={{ color: 'var(--text-secondary)' }}>No time slots available</W.p>
                  <W.p className="text-sm" style={{ color: 'var(--text-muted)' }}>Please select a different date</W.p>
                </W.div>
              ) : (
                <W.div
                  className="grid grid-cols-2 sm:grid-cols-3 gap-2 pb-2"
                  style={{
                    maxHeight: '280px',
                    overflowY: 'auto',
                    WebkitOverflowScrolling: 'touch',
                    overscrollBehavior: 'contain'
                  }}
                >
                  {getTimeSlots().map((slot, index) => {
                    const isSelected = isTimeSelected(slot.value);
                    // Every eligible professional is already booked for this slot. Disabled
                    // here so the customer picks a workable time up front, rather than being
                    // refused after entering payment details.
                    const isFull = slot.isUnavailable === true;

                    return (
                      <W.button
                        key={index}
                        onClick={() => !isFull && onTimeSelect(slot.value)}
                        disabled={isFull}
                        title={isFull ? 'Fully booked — please choose another time' : undefined}
                        className={`px-2.5 py-2.5 rounded-md border-2 text-xs sm:text-sm font-medium transition-all relative text-center flex items-center justify-center ${
                          isFull ? 'cursor-not-allowed line-through' : ''
                        }`}
                        style={
                          isFull
                            ? {
                                backgroundColor: 'var(--background)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-muted)',
                                opacity: 0.55
                              }
                            : isSelected
                              ? {
                                  backgroundColor: `${themeColors.brand.teal}1A`,
                                  borderColor: themeColors.button,
                                  color: themeColors.button
                                }
                              : {
                                  backgroundColor: 'var(--card-bg)',
                                  borderColor: 'var(--border)',
                                  color: 'var(--text-primary)'
                                }
                        }
                      >
                        <W.span>{slot.display}</W.span>
                        {isFull && <W.span className="absolute right-1 bottom-0.5 text-[8px] font-bold uppercase tracking-wide">Booked</W.span>}
                      </W.button>
                    );
                  })}
                </W.div>
              )}
            </W.div>
          </>
        )}

            {/* Proceed Button */}
            <W.button
              onClick={() => onSave(selectedDate, selectedTime)}
              disabled={bookingType === 'scheduled' && (!selectedDate || !selectedTime)}
              className="w-full py-2.5 sm:py-3.5 rounded-md text-xs sm:text-base font-semibold transition-colors mb-4"
              style={bookingType === 'instant' || (selectedDate && selectedTime) ? {
                backgroundColor: themeColors.button,
                color: 'white'
              } : {
                backgroundColor: 'var(--border)',
                color: 'var(--text-muted)',
                cursor: 'not-allowed'
              }}
            >
              Proceed to checkout
            </W.button>
          </W.div>
        </W.div>
      </W.div>
    </>
  );
};

export default TimeSlotModal;

