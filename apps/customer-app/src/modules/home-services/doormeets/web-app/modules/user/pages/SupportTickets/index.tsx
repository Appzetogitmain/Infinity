/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import { document, window } from '../../../../../web/dom';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from '../../../../../web/router';
import {
  FiArrowLeft, FiChevronRight, FiChevronDown, FiSend, FiX, FiPlus,
  FiMessageSquare, FiClock, FiCheckCircle, FiAlertCircle, FiRefreshCw, FiLifeBuoy
} from '../../../../../web/icons';
import { toast } from '../../../../../web/toast';
import api from '../../../../services/api';

// Keep in sync with Backend/models/Ticket.js's category enum — this list is what actually
// routes a ticket to the right team, so a value here that isn't in that enum would fail to save.
const TICKET_CATEGORIES = [
  { value: 'service_issue', label: 'Service Issue' },
  { value: 'booking_issue', label: 'Booking Issue' },
  { value: 'refund_issue', label: 'Refund Issue' },
  { value: 'payment_issue', label: 'Payment Issue' },
  { value: 'complaint', label: 'Complaint' },
  { value: 'worker_vendor_issue', label: 'Worker/Partner Issue' },
  { value: 'cancellation_issue', label: 'Cancellation Issue' },
  { value: 'technical_issue', label: 'Technical Issue' },
  { value: 'account_profile_issue', label: 'Account & Profile Issue' },
  { value: 'wallet_issue', label: 'Wallet Issue' },
  { value: 'pricing_charges', label: 'Pricing & Charges' },
  { value: 'feedback_suggestion', label: 'Feedback & Suggestion' },
  { value: 'other', label: 'Other' }
];

const LEGACY_CATEGORY_LABELS = {
  general: 'General',
  payout: 'Payout',
  booking: 'Booking',
  account: 'Account',
  technical: 'Technical'
};

const STATUS_META = {
  open: { label: 'Open', cls: 'bg-blue-50 text-blue-700 border-blue-100', dot: 'bg-blue-500' },
  in_progress: { label: 'In Progress', cls: 'bg-amber-50 text-amber-700 border-amber-100', dot: 'bg-amber-500' },
  waiting_on_user: { label: 'Awaiting Your Reply', cls: 'bg-purple-50 text-purple-700 border-purple-100', dot: 'bg-purple-500' },
  resolved: { label: 'Resolved', cls: 'bg-green-50 text-green-700 border-green-100', dot: 'bg-green-500' },
  closed: { label: 'Closed', cls: 'bg-gray-100 text-gray-600 border-gray-200', dot: 'bg-gray-400' }
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'resolved', label: 'Resolved' }
];

const MAX_SUBJECT = 150;
const MAX_MESSAGE = 3000;

const categoryLabel = (value) =>
  TICKET_CATEGORIES.find((c) => c.value === value)?.label || LEGACY_CATEGORY_LABELS[value] || 'General';

const statusMeta = (status) => STATUS_META[status] || STATUS_META.open;
const isDone = (status) => status === 'resolved' || status === 'closed';

const formatDate = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatTime = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
};

const dayKey = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toDateString();
};

const dayLabel = (value) => {
  const d = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return formatDate(value);
};

const StatusBadge = ({ status }) => {
  const meta = statusMeta(status);
  return (
    <W.span className={`inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${meta.cls}`}>
      <W.span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </W.span>
  );
};

const TicketSkeleton = () => (
  <W.div className="bg-card-bg border border-border-color rounded-xl p-4 animate-pulse">
    <W.div className="flex gap-2 mb-3">
      <W.div className="h-3 w-24 bg-gray-200/70 rounded" />
      <W.div className="h-3 w-16 bg-gray-200/70 rounded-full" />
    </W.div>
    <W.div className="h-4 w-3/4 bg-gray-200/70 rounded mb-2" />
    <W.div className="h-3 w-1/2 bg-gray-200/70 rounded" />
  </W.div>
);

const SupportTickets = () => {
  const navigate = useNavigate();
  const [tickets, setTickets] = useState([]);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState('all');

  const [showContactForm, setShowContactForm] = useState(false);
  const [isSubmitLoading, setIsSubmitLoading] = useState(false);
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [formData, setFormData] = useState({ category: '', subject: '', message: '' });

  const chatEndRef = useRef(null);

  const fetchMyTickets = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoadingTickets(true);
      setLoadError(false);
      const res = await api.get('/user/support/tickets');
      if (res.data?.success) {
        setTickets(res.data.data || []);
      }
    } catch (err) {
      console.error('Error fetching tickets:', err);
      setLoadError(true);
    } finally {
      setLoadingTickets(false);
    }
  }, []);

  useEffect(() => {
    fetchMyTickets();
  }, [fetchMyTickets]);

  // Close the category dropdown on an outside click.
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!event.target.closest('#ticket-category-dropdown')) {
        setIsCategoryOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Esc closes whichever modal is open.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (showContactForm) setShowContactForm(false);
      else if (selectedTicket) setSelectedTicket(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showContactForm, selectedTicket]);

  // Lock page scroll while a modal is open.
  useEffect(() => {
    const locked = Boolean(selectedTicket || showContactForm);
    document.body.style.overflow = locked ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [selectedTicket, showContactForm]);

  // Keep the newest message in view.
  useEffect(() => {
    if (selectedTicket) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [selectedTicket?._id, selectedTicket?.messages?.length]);

  const counts = useMemo(() => ({
    all: tickets.length,
    active: tickets.filter((t) => !isDone(t.status)).length,
    resolved: tickets.filter((t) => isDone(t.status)).length
  }), [tickets]);

  const visibleTickets = useMemo(() => {
    if (filter === 'active') return tickets.filter((t) => !isDone(t.status));
    if (filter === 'resolved') return tickets.filter((t) => isDone(t.status));
    return tickets;
  }, [tickets, filter]);

  const openForm = () => {
    setFormData({ category: '', subject: '', message: '' });
    setIsCategoryOpen(false);
    setShowContactForm(true);
  };

  const handleReplySubmit = async (e) => {
    e.preventDefault();
    const text = replyText.trim();
    if (!text || !selectedTicket || isReplying) return;

    try {
      setIsReplying(true);
      const res = await api.post(`/user/support/tickets/${selectedTicket._id}/reply`, { message: text });
      if (res.data?.success) {
        setSelectedTicket(res.data.ticket);
        setReplyText('');
        fetchMyTickets({ silent: true });
      }
    } catch (err) {
      console.error('Error replying to ticket:', err);
      toast.error(err.response?.data?.message || 'Failed to send reply');
    } finally {
      setIsReplying(false);
    }
  };

  const handleContactSubmit = async (e) => {
    e.preventDefault();
    const subject = formData.subject.trim();
    const message = formData.message.trim();

    if (!formData.category || !subject || !message) {
      toast.error('Please select a category and fill in subject and message');
      return;
    }

    try {
      setIsSubmitLoading(true);
      const res = await api.post('/user/support/tickets', {
        subject,
        message,
        category: formData.category,
        priority: 'medium'
      });

      if (res.data?.success) {
        toast.success('Your support ticket has been raised successfully!');
        setShowContactForm(false);
        setFilter('all');
        fetchMyTickets({ silent: true });
      }
    } catch (err) {
      console.error('Error creating ticket:', err);
      toast.error(err.response?.data?.message || 'Failed to raise support ticket');
    } finally {
      setIsSubmitLoading(false);
    }
  };

  const renderMessages = () => {
    let lastDay = '';
    return selectedTicket.messages.map((msg, idx) => {
      const isSupport = msg.sender === 'admin';
      const key = dayKey(msg.createdAt);
      const showDay = key !== lastDay;
      lastDay = key;
      return (
        <React.Fragment key={msg._id || idx}>
          {showDay && (
            <W.div className="flex justify-center my-1">
              <W.span className="text-[10px] font-semibold text-secondary-text bg-card-bg border border-border-color px-3 py-0.5 rounded-full">
                {dayLabel(msg.createdAt)}
              </W.span>
            </W.div>
          )}
          <W.div className={`flex ${isSupport ? 'justify-start' : 'justify-end'}`}>
            <W.div className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
              isSupport
                ? 'bg-card-bg text-dark-text border border-border-color rounded-tl-sm'
                : 'bg-[#0F766E] text-white rounded-tr-sm'
            }`}>
              <W.p className={`font-semibold text-[10px] mb-0.5 ${isSupport ? 'text-[#0F766E]' : 'text-white/70'}`}>
                {isSupport ? 'Infinity Support' : 'You'}
              </W.p>
              <W.p className="break-words whitespace-pre-wrap leading-relaxed">{msg.message}</W.p>
              {msg.attachment && (
                <W.a
                  href={msg.attachment}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-block mt-1.5 text-[11px] underline ${isSupport ? 'text-[#0F766E]' : 'text-white'}`}
                >
                  View attachment
                </W.a>
              )}
              <W.span className="text-[9px] block text-right mt-1 opacity-60">{formatTime(msg.createdAt)}</W.span>
            </W.div>
          </W.div>
        </React.Fragment>
      );
    });
  };

  const inputCls = 'w-full px-4 py-3 rounded-xl border border-border-color bg-card-bg text-dark-text text-sm focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 outline-none transition-all placeholder:text-gray-400';

  return (
    <W.div className="min-h-screen bg-light-bg pb-28" style={{ fontFamily: "'Inter', sans-serif" }}>
      {/* Header */}
      <W.div className="sticky top-0 z-30 bg-transparent backdrop-blur-xl border-b border-border-color">
        <W.div className="max-w-[1360px] mx-auto px-4 py-4">
          <W.div className="flex items-center gap-3">
            <W.button
              onClick={() => navigate(-1)}
              aria-label="Go back"
              className="w-9 h-9 rounded-md flex items-center justify-center shadow-sm border border-border-color cursor-pointer transition-colors"
              style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <FiArrowLeft className="w-5 h-5 text-dark-text" />
            </W.button>
            <W.div className="flex-1 min-w-0">
              <W.h1 className="text-xl font-bold text-dark-text tracking-tight leading-tight" style={{ fontFamily: "'Outfit', sans-serif" }}>
                Support Tickets
              </W.h1>
              <W.p className="text-[11px] text-secondary-text">Track your requests and chat with our team</W.p>
            </W.div>
            <W.button
              onClick={() => fetchMyTickets()}
              aria-label="Refresh tickets"
              disabled={loadingTickets}
              className="w-9 h-9 rounded-md flex items-center justify-center border border-border-color bg-card-bg text-dark-text cursor-pointer disabled:opacity-50"
            >
              <FiRefreshCw className={`w-4 h-4 ${loadingTickets ? 'animate-spin' : ''}`} />
            </W.button>
          </W.div>
        </W.div>
      </W.div>

      <W.main className="max-w-[1360px] mx-auto px-4 pt-4">
        {/* Summary + filters */}
        {!loadingTickets && !loadError && tickets.length > 0 && (
          <>
            <W.div className="grid grid-cols-3 gap-2.5 mb-4">
              {[
                { label: 'Total', value: counts.all, icon: FiMessageSquare, color: '#0F766E' },
                { label: 'Active', value: counts.active, icon: FiClock, color: '#D97706' },
                { label: 'Resolved', value: counts.resolved, icon: FiCheckCircle, color: '#16A34A' }
              ].map((s) => (
                <W.div key={s.label} className="bg-card-bg border border-border-color rounded-xl p-3 flex items-center gap-2.5">
                  <W.div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `${s.color}1A`, color: s.color }}>
                    <s.icon className="w-4 h-4" />
                  </W.div>
                  <W.div className="min-w-0">
                    <W.p className="text-base font-bold text-dark-text leading-none">{s.value}</W.p>
                    <W.p className="text-[10px] text-secondary-text mt-1">{s.label}</W.p>
                  </W.div>
                </W.div>
              ))}
            </W.div>

            <W.div className="flex gap-2 mb-4 overflow-x-auto no-scrollbar">
              {FILTERS.map((f) => (
                <W.button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    filter === f.key
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-card-bg text-secondary-text border-border-color hover:text-dark-text'
                  }`}
                >
                  {f.label} ({counts[f.key]})
                </W.button>
              ))}
            </W.div>
          </>
        )}

        {loadingTickets ? (
          <W.div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => <TicketSkeleton key={i} />)}
          </W.div>
        ) : loadError ? (
          <W.div className="bg-card-bg border border-border-color rounded-2xl p-8 text-center">
            <W.div className="w-12 h-12 mx-auto mb-3 rounded-full bg-red-50 text-red-500 flex items-center justify-center">
              <FiAlertCircle className="w-6 h-6" />
            </W.div>
            <W.h3 className="font-bold text-dark-text text-sm mb-1">Couldn't load your tickets</W.h3>
            <W.p className="text-xs text-secondary-text mb-4">Please check your connection and try again.</W.p>
            <W.button
              onClick={() => fetchMyTickets()}
              className="px-5 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-semibold cursor-pointer hover:bg-[#0B5C56] transition-colors"
            >
              Try again
            </W.button>
          </W.div>
        ) : tickets.length === 0 ? (
          <W.div className="bg-card-bg border border-border-color rounded-2xl p-8 text-center">
            <W.div className="w-14 h-14 mx-auto mb-3 rounded-full bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center">
              <FiLifeBuoy className="w-7 h-7" />
            </W.div>
            <W.h3 className="font-bold text-dark-text text-base mb-1" style={{ fontFamily: "'Outfit', sans-serif" }}>No tickets yet</W.h3>
            <W.p className="text-xs text-secondary-text max-w-xs mx-auto">
              Facing an issue with a booking, payment or service? Raise a ticket and our team will get back to you.
            </W.p>
          </W.div>
        ) : visibleTickets.length === 0 ? (
          <W.div className="bg-card-bg border border-border-color rounded-xl p-6 text-center text-xs text-secondary-text font-medium">
            No {filter} tickets.
          </W.div>
        ) : (
          <W.div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleTickets.map((ticket) => {
              const last = ticket.messages?.[ticket.messages.length - 1];
              const awaitingYou = ticket.status === 'waiting_on_user';
              return (
                <W.button
                  type="button"
                  key={ticket._id}
                  onClick={() => setSelectedTicket(ticket)}
                  className={`text-left bg-card-bg rounded-xl p-4 shadow-sm hover:shadow-md transition-all border cursor-pointer flex justify-between items-center gap-3 ${
                    awaitingYou ? 'border-purple-200' : 'border-border-color'
                  }`}
                >
                  <W.div className="min-w-0 flex-1">
                    <W.div className="flex items-center flex-wrap gap-2 mb-1.5">
                      <W.span className="text-[10px] font-bold text-gray-400">#{ticket.ticketNumber}</W.span>
                      <StatusBadge status={ticket.status} />
                    </W.div>
                    <W.h3 className="font-bold text-dark-text text-sm truncate">{ticket.subject}</W.h3>
                    {last && (
                      <W.p className="text-[11px] text-secondary-text mt-0.5 truncate">
                        {last.sender === 'admin' ? 'Support: ' : 'You: '}{last.message}
                      </W.p>
                    )}
                    <W.p className="text-[10px] text-secondary-text mt-1.5">
                      {categoryLabel(ticket.category)} • Updated {formatDate(ticket.updatedAt)}
                    </W.p>
                  </W.div>
                  <FiChevronRight className="w-4 h-4 text-secondary-text shrink-0" />
                </W.button>
              );
            })}
          </W.div>
        )}
      </W.main>

      {/* Fixed bottom action button */}
      <W.div className="fixed bottom-0 left-0 right-0 bg-transparent px-4 pointer-events-none z-30" style={{ paddingBottom: 'var(--bottom-bar-pb)' }}>
        <W.div className="max-w-[1360px] mx-auto pointer-events-auto">
          <W.button
            onClick={openForm}
            className="w-full bg-gradient-to-r from-[#0F766E] to-[#0B5C56] text-white rounded-xl py-3 text-sm font-bold shadow-lg hover:shadow-xl transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
            style={{ fontFamily: "'Outfit', sans-serif" }}
          >
            <FiPlus className="w-4 h-4" />
            Raise a Ticket
          </W.button>
        </W.div>
      </W.div>

      {/* Ticket chat */}
      {selectedTicket && (
        <W.div
          className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center sm:p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setSelectedTicket(null); }}
        >
          <W.div className="bg-card-bg border border-border-color rounded-t-2xl sm:rounded-2xl w-full max-w-lg h-[88vh] sm:h-[80vh] flex flex-col overflow-hidden shadow-2xl">
            <W.div className="border-b border-border-color px-5 py-4 flex items-start justify-between gap-3">
              <W.div className="min-w-0">
                <W.div className="flex items-center flex-wrap gap-2 mb-1">
                  <W.span className="text-[11px] font-bold text-gray-400">#{selectedTicket.ticketNumber}</W.span>
                  <StatusBadge status={selectedTicket.status} />
                </W.div>
                <W.h2 className="text-base font-bold text-dark-text break-words" style={{ fontFamily: "'Outfit', sans-serif" }}>
                  {selectedTicket.subject}
                </W.h2>
                <W.p className="text-[11px] text-secondary-text mt-0.5">
                  {categoryLabel(selectedTicket.category)} • Raised {formatDate(selectedTicket.createdAt)}
                </W.p>
              </W.div>
              <W.button
                onClick={() => setSelectedTicket(null)}
                aria-label="Close"
                className="p-2 hover:bg-gray-500/10 rounded-full transition-colors cursor-pointer text-dark-text shrink-0"
              >
                <FiX className="w-5 h-5" />
              </W.button>
            </W.div>

            <W.div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-light-bg">
              {renderMessages()}
              <W.div ref={chatEndRef} />
            </W.div>

            {selectedTicket.status !== 'closed' ? (
              <>
                {selectedTicket.status === 'resolved' && (
                  <W.p className="px-4 pt-2 text-[11px] text-secondary-text text-center bg-card-bg">
                    This ticket is marked resolved. Replying will reopen it.
                  </W.p>
                )}
                <W.form onSubmit={handleReplySubmit} className="p-3 sm:p-4 border-t border-border-color bg-card-bg flex gap-2 items-end">
                  <W.textarea
                    rows={1}
                    required
                    maxLength={MAX_MESSAGE}
                    placeholder="Type your message..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleReplySubmit(e);
                      }
                    }}
                    className="flex-1 px-4 py-2.5 border border-border-color rounded-xl outline-none text-sm bg-light-bg text-dark-text focus:border-[#0F766E] resize-none max-h-28"
                  />
                  <W.button
                    type="submit"
                    disabled={isReplying || !replyText.trim()}
                    aria-label="Send reply"
                    className="bg-[#0F766E] text-white w-10 h-10 rounded-xl hover:bg-[#0B5C56] transition-colors flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                  >
                    {isReplying
                      ? <W.div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      : <FiSend className="w-4 h-4" />}
                  </W.button>
                </W.form>
              </>
            ) : (
              <W.div className="p-4 text-center text-sm text-secondary-text bg-card-bg border-t border-border-color font-medium">
                This ticket has been closed. Raise a new ticket if you need more help.
              </W.div>
            )}
          </W.div>
        </W.div>
      )}

      {/* Raise ticket form */}
      {showContactForm && (
        <W.div
          className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center sm:p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setShowContactForm(false); }}
        >
          <W.div className="bg-card-bg border border-border-color rounded-t-2xl sm:rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">
            <W.div className="sticky top-0 bg-card-bg border-b border-border-color px-5 py-4 z-10 flex items-center justify-between">
              <W.div>
                <W.h2 className="text-lg font-bold text-dark-text" style={{ fontFamily: "'Outfit', sans-serif" }}>Raise a Ticket</W.h2>
                <W.p className="text-[11px] text-secondary-text">We usually respond within 24 hours</W.p>
              </W.div>
              <W.button
                onClick={() => setShowContactForm(false)}
                aria-label="Close"
                className="p-2 hover:bg-gray-500/10 rounded-full transition-colors cursor-pointer text-dark-text"
              >
                <FiX className="w-5 h-5" />
              </W.button>
            </W.div>

            <W.form onSubmit={handleContactSubmit} className="p-5 space-y-4">
              <W.div id="ticket-category-dropdown" className="relative">
                <W.label className="block text-sm font-semibold text-dark-text mb-1.5">Category</W.label>
                <W.button
                  type="button"
                  onClick={() => setIsCategoryOpen((prev) => !prev)}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border bg-card-bg text-sm text-left transition-all cursor-pointer ${
                    isCategoryOpen ? 'border-[#0F766E] ring-2 ring-[#0F766E]/15' : 'border-border-color'
                  }`}
                >
                  <W.span className={formData.category ? 'text-dark-text font-medium' : 'text-gray-400'}>
                    {formData.category ? categoryLabel(formData.category) : 'Select a category'}
                  </W.span>
                  <FiChevronDown className={`w-4 h-4 text-secondary-text shrink-0 transition-transform ${isCategoryOpen ? 'rotate-180' : ''}`} />
                </W.button>

                {isCategoryOpen && (
                  <W.div className="absolute z-20 left-0 right-0 mt-1.5 bg-card-bg border border-border-color rounded-xl shadow-xl max-h-52 overflow-y-auto">
                    {TICKET_CATEGORIES.map((cat) => (
                      <W.button
                        key={cat.value}
                        type="button"
                        onClick={() => {
                          setFormData((prev) => ({ ...prev, category: cat.value }));
                          setIsCategoryOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2.5 text-sm font-medium border-b border-border-color last:border-0 transition-colors cursor-pointer ${
                          formData.category === cat.value
                            ? 'bg-[#0F766E]/10 text-[#0F766E]'
                            : 'text-dark-text hover:bg-gray-500/5'
                        }`}
                      >
                        {cat.label}
                      </W.button>
                    ))}
                  </W.div>
                )}
                <W.p className="text-[11px] text-secondary-text mt-1.5">Choosing the right category helps us route and resolve your issue faster.</W.p>
              </W.div>

              <W.div>
                <W.label className="block text-sm font-semibold text-dark-text mb-1.5">Subject</W.label>
                <W.input
                  type="text"
                  required
                  maxLength={MAX_SUBJECT}
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  className={inputCls}
                  placeholder="Brief description of your issue"
                />
              </W.div>

              <W.div>
                <W.div className="flex items-center justify-between mb-1.5">
                  <W.label className="block text-sm font-semibold text-dark-text">Message</W.label>
                  <W.span className="text-[10px] text-secondary-text">{formData.message.length}/{MAX_MESSAGE}</W.span>
                </W.div>
                <W.textarea
                  required
                  maxLength={MAX_MESSAGE}
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  rows={5}
                  className={`${inputCls} resize-none`}
                  placeholder="Describe your issue in detail..."
                />
              </W.div>

              <W.button
                type="submit"
                disabled={isSubmitLoading}
                className="w-full bg-gradient-to-r from-[#0F766E] to-[#0B5C56] text-white rounded-xl py-3 px-4 text-sm font-bold shadow-md hover:shadow-lg transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                style={{ fontFamily: "'Outfit', sans-serif" }}
              >
                {isSubmitLoading
                  ? <W.div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  : <><FiSend className="w-4 h-4" />Submit Ticket</>}
              </W.button>
            </W.form>
          </W.div>
        </W.div>
      )}
    </W.div>
  );
};

export default SupportTickets;
