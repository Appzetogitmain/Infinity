/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../web/elements';
import { window } from '../../../../web/dom';
import React, { useLayoutEffect, useState, useEffect } from 'react';
import { useNavigate } from '../../../../web/router';
import { FiArrowLeft, FiFileText } from '../../../../web/icons';
import { configService } from '../../../services/configService';

const TermsAndConditions = () => {
  const navigate = useNavigate();
  const [termsText, setTermsText] = useState('Loading Terms & Conditions...');

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const res = await configService.getSettings();
        if (res.success && res.settings?.termsAndConditions) {
          setTermsText(res.settings.termsAndConditions);
        } else {
          setTermsText('Terms and Conditions details will be available soon.');
        }
      } catch (error) {
        console.error('Failed to fetch terms settings:', error);
        setTermsText('Terms and Conditions details will be available soon.');
      }
    };
    fetchSettings();
  }, []);

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <W.div className="min-h-screen pb-20" style={{ backgroundColor: 'var(--background)' }}>
      {/* Header */}
      <W.header className="sticky top-0 z-40 border-b shadow-sm" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)' }}>
        <W.div className="px-4 py-4 flex items-center gap-3">
          <W.button
            onClick={() => navigate(-1)}
            className="p-2 -ml-2 rounded-full transition-colors"
          >
            <FiArrowLeft className="w-6 h-6" style={{ color: 'var(--text-primary)' }} />
          </W.button>
          <W.h1 className="text-xl font-normal" style={{ color: 'var(--text-primary)' }}>Terms & Conditions</W.h1>
        </W.div>
      </W.header>

      <W.main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        {/* Dynamic Terms Content */}
        <W.div className="rounded-3xl p-6 shadow-sm border" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
          <W.h3 className="text-sm font-semibold mb-4 uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
            <FiFileText className="w-4 h-4 text-[#0F766E]" /> Policy & Agreement Terms
          </W.h3>
          <W.div 
            className="text-sm leading-relaxed" 
            style={{ color: 'var(--text-secondary)' }}
          >
            {termsText.split(/\n{2,}|\r?\n/).filter(p => p.trim()).map((paragraph, i) => (
              <W.p key={i} className="mb-2">{paragraph}</W.p>
            ))}
          </W.div>
        </W.div>
      </W.main>
    </W.div>
  );
};

export default TermsAndConditions;
