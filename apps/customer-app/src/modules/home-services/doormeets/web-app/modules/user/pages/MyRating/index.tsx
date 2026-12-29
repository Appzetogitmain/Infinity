/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import React, { useState, useEffect } from 'react';
import { useNavigate } from '../../../../../web/router';
import { FiArrowLeft, FiStar, FiUser, FiBriefcase, FiCalendar, FiMessageSquare, FiLoader } from '../../../../../web/icons';
import { toast } from '../../../../../web/toast';
import bookingService from '../../../../services/bookingService';
import { apiCache } from '../../../../utils/apiCache';

const RATINGS_CACHE_KEY = 'user:ratings:page1';

const MyRating = () => {
  const navigate = useNavigate();

  // Initialize from cache instantly — no spinner on revisit
  const [ratings, setRatings] = useState(() => {
    const cached = apiCache.getStale(RATINGS_CACHE_KEY);
    return cached?.data || [];
  });
  const [isLoading, setIsLoading] = useState(() => {
    const cached = apiCache.getStale(RATINGS_CACHE_KEY);
    return !cached?.data?.length;
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0 });

  const fetchRatings = async (page = 1) => {
    try {
      if (page === 1) {
        // SWR: show stale instantly, refresh in background if expired
        const stale = apiCache.getStale(RATINGS_CACHE_KEY);
        if (stale) {
          setRatings(stale.data || []);
          if (stale.pagination) setPagination(stale.pagination);
          if (!apiCache.isExpired(RATINGS_CACHE_KEY)) {
            setIsLoading(false);
            return; // Cache still valid, skip fetch
          }
          // Expired — silent background refresh
          setIsLoading(false);
          const res = await bookingService.getRatings({ page, limit: 10 });
          if (res.success) {
            setRatings(res.data);
            setPagination(res.pagination);
            apiCache.set(RATINGS_CACHE_KEY, res, 60);
          }
          return;
        }
      }
      setIsLoading(true);
      const response = await bookingService.getRatings({ page, limit: 10 });
      if (response.success) {
        const newRatings = page === 1 ? response.data : [...ratings, ...response.data];
        setRatings(newRatings);
        setPagination(response.pagination);
        if (page === 1) apiCache.set(RATINGS_CACHE_KEY, response, 60);
      } else {
        toast.error(response.message || 'Failed to fetch ratings');
      }
    } catch (error) {
      console.error('Error fetching ratings:', error);
      toast.error('Failed to load ratings');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRatings();
  }, []);

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  return (
    <W.div className="min-h-screen pb-24" style={{ backgroundColor: 'var(--background)' }}>
      {/* Header */}
      <W.header className="sticky top-0 z-30 border-b backdrop-blur-xl w-full" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)' }}>
        <W.div className="max-w-5xl mx-auto px-4 pt-3.5 pb-2.5 flex items-center justify-between">
          <W.div className="flex items-center gap-3">
            <W.button
              type="button"
              onClick={() => navigate(-1)}
              className="w-10 h-10 rounded-xl flex items-center justify-center shadow-sm border cursor-pointer transition-colors"
              style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <FiArrowLeft className="w-5 h-5" />
            </W.button>
            <W.h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>My Reviews</W.h1>
          </W.div>
        </W.div>
      </W.header>

      <W.main className="max-w-5xl mx-auto px-4 py-4">
        {isLoading && pagination.page === 1 ? (
          <W.div className="flex flex-col items-center justify-center py-20">
            <FiLoader className="w-10 h-10 text-[#0F766E] animate-spin mb-4" />
            <W.p className="font-medium text-sm" style={{ color: 'var(--text-secondary)' }}>Fetching your reviews...</W.p>
          </W.div>
        ) : ratings.length > 0 ? (
          <W.div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {ratings.map((rating, idx) => (
              <W.div
                key={rating._id || idx}
                className="rounded-xl p-3.5 shadow-xs border space-y-2.5 hover:shadow-md transition-all"
                style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}
              >
                <W.div className="flex justify-between items-start gap-2">
                  <W.div className="flex gap-2.5 min-w-0 flex-1">
                    <W.div className="w-10 h-10 rounded-lg bg-orange-500/10 flex items-center justify-center shrink-0 overflow-hidden border border-orange-500/20">
                      {rating.vendorId?.profilePhoto ? (
                        <W.img src={rating.vendorId.profilePhoto} alt={rating.vendorId.name} className="w-full h-full object-cover" />
                      ) : (
                        <FiUser className="w-5 h-5 text-amber-500" />
                      )}
                    </W.div>
                    <W.div className="min-w-0 flex-1">
                      <W.h4 className="font-bold text-xs sm:text-sm tracking-tight truncate" style={{ color: 'var(--text-primary)' }}>{rating.vendorId?.businessName || rating.vendorId?.name || 'Service Partner'}</W.h4>
                      <W.div className="flex items-center gap-2 mt-0.5">
                        <W.div className="flex shrink-0">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <FiStar
                              key={s}
                              className={`w-3 h-3 ${s <= rating.rating ? 'text-amber-400 fill-amber-400' : 'text-gray-400/30'}`}
                            />
                          ))}
                        </W.div>
                        <W.span className="text-[10px] font-bold uppercase truncate" style={{ color: 'var(--text-muted)' }}>{formatDate(rating.reviewedAt)}</W.span>
                      </W.div>
                    </W.div>
                  </W.div>
                  <W.div className="bg-orange-500/10 px-2 py-0.5 rounded-md border border-orange-500/20 max-w-[140px] shrink-0">
                    <W.span className="text-[9.5px] font-bold text-[#0F766E] uppercase tracking-wider block truncate">{rating.serviceName || rating.serviceId?.title}</W.span>
                  </W.div>
                </W.div>

                {rating.review && (
                  <W.p className="text-xs sm:text-xs leading-relaxed font-medium pl-2.5 border-l-3 border-[#0F766E]/30 italic" style={{ color: 'var(--text-secondary)' }}>
                    "{rating.review}"
                  </W.p>
                )}

                {rating.reviewImages && rating.reviewImages.length > 0 && (
                  <W.div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                    {rating.reviewImages.map((img, i) => (
                      <W.img key={i} src={img} className="w-16 h-16 rounded-lg object-cover shrink-0 border" style={{ borderColor: 'var(--border)' }} alt="Review" />
                    ))}
                  </W.div>
                )}

                <W.div className="pt-2 border-t flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                  <W.div className="flex items-center gap-1.5">
                    <FiBriefcase className="w-3 h-3" style={{ color: 'var(--text-muted)' }} />
                    <W.span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>Booking #{rating.bookingNumber || rating.bookingId}</W.span>
                  </W.div>
                  <W.button
                    type="button"
                    onClick={() => navigate(`/user/booking/${rating._id}`)}
                    className="text-[11px] font-bold text-[#0F766E] hover:underline cursor-pointer"
                  >
                    View Details
                  </W.button>
                </W.div>
              </W.div>
            ))}

            {/* Load More */}
            {pagination.total > ratings.length && (
              <W.button
                onClick={() => fetchRatings(pagination.page + 1)}
                className="w-full py-3.5 bg-card-bg rounded-md border border-border-color text-secondary-text font-bold flex items-center justify-center gap-2 hover:bg-gray-800/10 transition-colors cursor-pointer"
              >
                {isLoading ? <FiLoader className="animate-spin" /> : 'Load More Reviews'}
              </W.button>
            )}
          </W.div>
        ) : (
          <W.div className="bg-card-bg rounded-md p-6 sm:p-8 text-center shadow-md border border-dashed border-border-color py-12 sm:py-16">
            <W.div className="w-16 h-16 rounded-full bg-card-bg border border-border-color flex items-center justify-center mb-4 mx-auto">
              <FiStar className="w-10 h-10 text-secondary-text" />
            </W.div>
            <W.h3 className="text-lg font-bold text-dark-text mb-2">No Reviews Yet</W.h3>
            <W.p className="text-secondary-text text-xs sm:text-sm font-medium max-w-sm mx-auto">
              You haven't reviewed any services yet. After completing a booking, you can rate your experience!
            </W.p>
            <W.button
              onClick={() => navigate('/user/my-bookings')}
              className="mt-5 px-6 py-2.5 bg-[#0F766E] text-white rounded-md font-bold text-xs sm:text-sm shadow-md active:scale-95 transition-all cursor-pointer"
            >
              Go to My Bookings
            </W.button>
          </W.div>
        )}
      </W.main>
    </W.div>
  );
};

export default MyRating;
