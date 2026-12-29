/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import { navigator, window } from '../../../../../web/dom';
import React, { useState, useEffect } from 'react';
import { useNavigate } from '../../../../../web/router';
import { toast } from '../../../../../web/toast';

import { FiCopy, FiCheck, FiArrowLeft, FiGift } from '../../../../../web/icons';
import { FaWhatsapp, FaFacebookMessenger } from '../../../../../web/icons';
import api from '../../../../services/api';
import { themeColors } from '../../../../theme';
import { userAuthService } from '../../../../services/authService';
import NotificationBell from '../../components/common/NotificationBell';

const Rewards = () => {
  const navigate = useNavigate();
  const [referralData, setReferralData] = useState({
    referralCode: '',
    referrerReward: 100,
    refereeReward: 100,
    successfulReferrals: 0,
    totalEarnings: 0
  });
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  // Doormeets asks for a friend's code at sign-up. Infinity has its own sign-up, so it is asked here.
  const [friendCode, setFriendCode] = useState('');
  const useFriendCode = async () => {
    try {
      await api.post('/users/profile/referral/use', { code: friendCode });
      setReferralData((now) => ({ ...now, canUseCode: false }));
      toast.success('Code saved');
    } catch (error) {
      toast.error(error?.response?.data?.message || 'This code did not work');
    }
  };

  useEffect(() => {
    const fetchReferralDetails = async () => {
      try {
        const response = await userAuthService.getReferralDetails();
        if (response.success) {
          setReferralData({
            referralCode: response.referralCode,
            referrerReward: response.referrerReward,
            refereeReward: response.refereeReward,
            successfulReferrals: response.successfulReferrals,
            totalEarnings: response.totalEarnings,
            canUseCode: response.canUseCode
          });
        }
      } catch (error) {
        console.error('Error fetching referral details:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchReferralDetails();
  }, []);

  const handleCopyCode = () => {
    const code = referralData.referralCode;
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      setCopiedCode(true);
      toast.success('Referral code copied!');
      setTimeout(() => setCopiedCode(false), 2500);
    }).catch(() => {
      toast.error('Failed to copy');
    });
  };

  const handleCopyLink = () => {
    const referralLink = `https://infinitysuperapp.com`;
    navigator.clipboard.writeText(referralLink).then(() => {
      setCopiedLink(true);
      toast.success('Link copied to clipboard!');
      setTimeout(() => setCopiedLink(false), 2500);
    }).catch(() => {
      toast.error('Failed to copy');
    });
  };

  const handleShareWhatsApp = () => {
    const text = `Join Infinity using my referral code ${referralData.referralCode} and get ₹${referralData.refereeReward} welcome reward in your wallet!`;
    const url = `https://infinitysuperapp.com`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`, '_blank');
  };

  const handleShareMessenger = () => {
    const url = `https://infinitysuperapp.com`;
    window.open(`https://www.facebook.com/dialog/send?link=${encodeURIComponent(url)}&app_id=your-app-id`, '_blank');
  };

  return (
    <W.div
      className="min-h-screen transition-colors duration-200"
      style={{ backgroundColor: 'var(--background)' }}
    >
      {/* Header */}
      <W.div 
        className="sticky top-0 z-50 border-b px-4 py-4 shadow-xs transition-colors w-full"
        style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}
      >
        <W.div className="max-w-[1360px] mx-auto px-0 md:px-4 lg:px-8 flex items-center justify-between">
          <W.div className="flex items-center gap-3">
            <W.button
              onClick={() => navigate(-1)}
              className="w-9 h-9 md:w-10 md:h-10 rounded-md flex items-center justify-center shadow-sm border cursor-pointer transition-colors"
              style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <FiArrowLeft className="w-5 h-5" />
            </W.button>
            <W.div className="flex items-center gap-2">
              <FiGift className="w-5 h-5 text-[#0F766E]" />
              <W.h1 className="text-lg md:text-xl font-black" style={{ color: 'var(--text-primary)', fontFamily: "'Outfit', sans-serif" }}>Refer & Earn</W.h1>
            </W.div>
          </W.div>
          <NotificationBell />
        </W.div>
      </W.div>

      <W.main className="max-w-[1360px] mx-auto w-full px-3 md:px-8 lg:px-12 py-3 md:py-5">
        <W.div className="grid grid-cols-1 md:grid-cols-12 gap-4 lg:gap-5 items-start">
          {/* Left Column: Main Referral Card */}
          <W.div className="md:col-span-7 lg:col-span-7">
            <W.div 
              className="relative overflow-hidden border rounded-xl p-4 shadow-xs transition-colors"
              style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}
            >
              {/* Dotted Pattern Background */}
              <W.div className="absolute inset-0 opacity-5 dark:opacity-10 pointer-events-none">
                <W.div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,_var(--text-primary)_1px,_transparent_1px)] bg-[length:20px_20px]"></W.div>
              </W.div>

              <W.div className="relative space-y-3.5">
                <W.div className="flex items-start gap-3">
                  <W.div className="flex-1">
                    <W.h2 className="text-base md:text-lg font-extrabold mb-0.5" style={{ color: 'var(--text-primary)', fontFamily: "'Outfit', sans-serif" }}>
                      Refer and get FREE services
                    </W.h2>
                    <W.p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      Invite friends. They get ₹{referralData.refereeReward} on signup. You get ₹{referralData.referrerReward} on first booking completion.
                    </W.p>
                  </W.div>
                  {/* Gift Box Illustration */}
                  <W.div className="relative shrink-0">
                    <W.div className="w-10 h-10 bg-yellow-400 rounded-xl flex items-center justify-center transform rotate-12 shadow-sm">
                      <W.span className="text-xl">🎁</W.span>
                    </W.div>
                  </W.div>
                </W.div>

                {/* Referral Code Display Box */}
                <W.div 
                  className="border rounded-xl py-2 px-3 flex items-center justify-between shadow-xs transition-colors"
                  style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)' }}
                >
                  <W.div>
                    <W.p className="text-[9px] uppercase tracking-widest font-extrabold mb-0.5" style={{ color: 'var(--text-muted)' }}>Referral Code</W.p>
                    <W.p className="text-base font-bold tracking-wide font-mono" style={{ color: 'var(--text-primary)' }}>{referralData.referralCode || '------'}</W.p>
                  </W.div>
                  <W.button
                    onClick={handleCopyCode}
                    className={`flex items-center gap-1.5 px-3 py-1 text-[10px] font-extrabold rounded-lg transition-all duration-200 cursor-pointer uppercase tracking-wider ${
                      copiedCode
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {copiedCode ? (
                      <>
                        <FiCheck className="w-3 h-3 stroke-[3]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <FiCopy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </W.button>
                </W.div>

                {/* Stats Box */}
                <W.div className="grid grid-cols-2 gap-3.5">
                  <W.div 
                    className="border rounded-xl p-2.5 shadow-xs text-center transition-colors"
                    style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)' }}
                  >
                    <W.p className="text-[9px] font-extrabold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-muted)' }}>Total Referrals</W.p>
                    <W.p className="text-lg font-black text-emerald-600 dark:text-emerald-400" style={{ fontFamily: "'Outfit', sans-serif" }}>{referralData.successfulReferrals}</W.p>
                  </W.div>
                  <W.div 
                    className="border rounded-xl p-2.5 shadow-xs text-center transition-colors"
                    style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)' }}
                  >
                    <W.p className="text-[9px] font-extrabold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-muted)' }}>Total Earnings</W.p>
                    <W.p className="text-lg font-black text-teal-600 dark:text-teal-400" style={{ fontFamily: "'Outfit', sans-serif" }}>₹{referralData.totalEarnings}</W.p>
                  </W.div>
                </W.div>

                {/* Refer Via Section */}
                <W.div className="pt-0.5">
                  <W.p className="text-[9px] font-extrabold uppercase tracking-widest mb-1.5" style={{ color: 'var(--text-muted)' }}>Refer via</W.p>
                  <W.div className="flex gap-4">
                    {/* WhatsApp */}
                    <W.button
                      onClick={handleShareWhatsApp}
                      className="flex flex-col items-center gap-1 cursor-pointer group"
                    >
                      <W.div className="w-9 h-9 bg-[#25D366] rounded-full flex items-center justify-center shadow-xs transition-transform group-hover:scale-105 active:scale-95">
                        <FaWhatsapp className="w-4.5 h-4.5 text-white" />
                      </W.div>
                      <W.span className="text-[9px] font-bold" style={{ color: 'var(--text-secondary)' }}>Whatsapp</W.span>
                    </W.button>

                    {/* Messenger */}
                    <W.button
                      onClick={handleShareMessenger}
                      className="flex flex-col items-center gap-1 cursor-pointer group"
                    >
                      <W.div className="w-9 h-9 bg-[#0084FF] rounded-full flex items-center justify-center shadow-xs transition-transform group-hover:scale-105 active:scale-95">
                        <FaFacebookMessenger className="w-4 h-4 text-white" />
                      </W.div>
                      <W.span className="text-[9px] font-bold" style={{ color: 'var(--text-secondary)' }}>Messenger</W.span>
                    </W.button>

                    {/* Copy Link */}
                    <W.button
                      onClick={handleCopyLink}
                      className="flex flex-col items-center gap-1 cursor-pointer group"
                    >
                      <W.div className={`w-9 h-9 rounded-full flex items-center justify-center shadow-xs transition-transform group-hover:scale-105 active:scale-95 ${
                        copiedLink ? 'bg-emerald-700' : 'bg-emerald-600'
                      }`}>
                        {copiedLink ? (
                          <FiCheck className="w-4 h-4 text-white stroke-[3]" />
                        ) : (
                          <FiCopy className="w-4 h-4 text-white" />
                        )}
                      </W.div>
                      <W.span className="text-[9px] font-bold" style={{ color: copiedLink ? '#10b981' : 'var(--text-secondary)' }}>
                        {copiedLink ? 'Copied!' : 'Copy Link'}
                      </W.span>
                    </W.button>
                  </W.div>
                </W.div>
              </W.div>
            </W.div>
          </W.div>

          {/* Right Column: How It Works & Scratch Cards */}
          <W.div className="md:col-span-5 lg:col-span-5 space-y-4">
            {referralData.canUseCode && (
              <W.div className="p-4 border rounded-xl shadow-xs" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
                <W.h3 className="text-xs md:text-sm font-extrabold mb-3" style={{ color: 'var(--text-primary)', fontFamily: "'Outfit', sans-serif" }}>Have a friend's code?</W.h3>
                <W.div className="flex gap-2">
                  <W.input
                    type="text"
                    placeholder="Enter code"
                    maxLength={6}
                    value={friendCode}
                    onChange={(e) => setFriendCode(e.target.value.toUpperCase())}
                    className="flex-1 min-w-0 h-11 px-3 border rounded-lg text-xs font-bold"
                    style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                  <W.button
                    onClick={useFriendCode}
                    disabled={friendCode.trim().length < 6}
                    className="px-5 h-11 text-white font-extrabold text-xs rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: '#0F766E' }}
                  >
                    Apply
                  </W.button>
                </W.div>
              </W.div>
            )}
            {/* How it works Section */}
            <W.div 
              className="p-4 border rounded-xl shadow-xs transition-colors"
              style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}
            >
              <W.h3 className="text-xs md:text-sm font-extrabold mb-3" style={{ color: 'var(--text-primary)', fontFamily: "'Outfit', sans-serif" }}>How it works?</W.h3>

              <W.div className="relative pl-6 space-y-3">
                {/* Vertical Line */}
                <W.div 
                  className="absolute left-3 top-1.5 bottom-1.5 w-0.5"
                  style={{ backgroundColor: 'var(--border)' }}
                ></W.div>

                {/* Step 1 */}
                <W.div className="relative">
                  <W.div 
                    className="absolute -left-6 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black transition-colors border border-border-color"
                    style={{ backgroundColor: 'var(--background)', color: 'var(--text-primary)' }}
                  >
                    1
                  </W.div>
                  <W.p className="text-[11px] pt-0.5 font-bold" style={{ color: 'var(--text-secondary)' }}>Invite friends & get rewarded</W.p>
                </W.div>

                {/* Step 2 */}
                <W.div className="relative">
                  <W.div 
                    className="absolute -left-6 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black transition-colors border border-border-color"
                    style={{ backgroundColor: 'var(--background)', color: 'var(--text-primary)' }}
                  >
                    2
                  </W.div>
                  <W.p className="text-[11px] pt-0.5 font-bold" style={{ color: 'var(--text-secondary)' }}>They get ₹{referralData.refereeReward} wallet bonus instantly upon signup</W.p>
                </W.div>

                {/* Step 3 */}
                <W.div className="relative">
                  <W.div 
                    className="absolute -left-6 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black transition-colors border border-border-color"
                    style={{ backgroundColor: 'var(--background)', color: 'var(--text-primary)' }}
                  >
                    3
                  </W.div>
                  <W.p className="text-[11px] pt-0.5 font-bold" style={{ color: 'var(--text-secondary)' }}>You get ₹{referralData.referrerReward} once their first booking is completed</W.p>
                </W.div>
              </W.div>
            </W.div>


          </W.div>
        </W.div>
      </W.main>
    </W.div>
  );
};

export default Rewards;
