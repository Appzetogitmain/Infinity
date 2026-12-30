/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import React, { useRef, useEffect, useState } from 'react';
import { useNavigate } from '../../../../../web/router';
import { FiArrowLeft, FiGlobe } from '../../../../../web/icons';
import * as FiIcons from '../../../../../web/icons';
import { gsap } from '../../../../../web/gsap';
import Logo from '../../../../components/common/Logo';
import { configService } from '../../../../services/configService';

const AboutDoormeets = () => {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  
  const [aboutConfig, setAboutConfig] = useState({
    title: 'Welcome to Infinity',
    subtitle: 'Your trusted partner for premium home and personal care services.',
    happyCustomers: '',
    servicePartners: '',
    appRating: '',
    mission: 'Infinity is dedicated to revolutionizing how you experience home services. We connect you with top-tier professionals to deliver safe, reliable, and high-quality services right at your doorstep. We believe in making life simpler, one service at a time.',
    logoUrl: '',
    features: [
      { title: 'Expert Providers', description: 'Verified professionals for all your needs', iconName: 'FiUsers' },
      { title: 'Safe & Secure', description: 'Your safety is our top priority', iconName: 'FiShield' },
      { title: 'On-Time Service', description: 'Punctual delivery at your convenience', iconName: 'FiClock' },
      { title: 'Quality Assured', description: 'Service with 100% satisfaction guarantee', iconName: 'FiAward' }
    ],
    steps: [
      { title: 'Book Details', desc: 'Select service & schedule time', iconName: 'FiSmartphone' },
      { title: 'Get Matched', desc: 'We assign a top-rated pro', iconName: 'FiUsers' },
      { title: 'Relax', desc: 'Enjoy high-quality service', iconName: 'FiSmile' }
    ]
  });

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const res = await configService.getSettings(true);
        const cfg = res?.settings?.aboutPageConfig || res?.aboutPageConfig;
        if (cfg) {
          setAboutConfig(cfg);
        }
      } catch (err) {
        console.error('Failed to load dynamic about page config', err);
      }
    };
    fetchSettings();
  }, []);

  useEffect(() => {
    // Entrance animation
    const ctx = gsap.context(() => {
      gsap.from('.animate-item', {
        y: 20,
        opacity: 0,
        duration: 0.6,
        stagger: 0.1,
        ease: 'power2.out'
      });
    }, containerRef);

    return () => ctx.revert();
  }, []);

  // Gradient Definition for inline styles
  const doormeetsGradient = 'linear-gradient(135deg, #0F766E 0%, #0B5C56 100%)';
  const doormeetsTextGradient = {
    background: doormeetsGradient,
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
  };

  // Real admin-set values only — an unset stat is dropped from the row instead of showing a
  // fabricated "10K+"/"500+"/"4.8" placeholder.
  const stats = [
    { number: aboutConfig.happyCustomers, label: 'Happy Customers' },
    { number: aboutConfig.servicePartners, label: 'Service Partners' },
    ...(aboutConfig.appRating ? [{ number: aboutConfig.appRating, label: 'App Rating' }] : []),
  ].filter(stat => stat.number);

  // Helper to render icon dynamically by string name
  const renderDynamicIcon = (iconName, className, styleProps = {}) => {
    const IconComponent = FiIcons[iconName];
    if (IconComponent) {
      return <IconComponent className={className} style={styleProps} />;
    }
    return <FiIcons.FiCheckCircle className={className} style={styleProps} />;
  };

  return (
    <W.div ref={containerRef} className="min-h-screen pb-10" style={{ backgroundColor: 'var(--background)' }}>
      {/* SVG Gradient Definition */}
      <W.svg width="0" height="0" className="absolute">
        <W.linearGradient id="doormeets-about-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <W.stop offset="0%" stopColor="#0F766E" />
          <W.stop offset="50%" stopColor="#0B5C56" />
          <W.stop offset="100%" stopColor="#D56C67" />
        </W.linearGradient>
      </W.svg>
 
      {/* Header */}
      <W.header className="sticky top-0 z-30 border-b backdrop-blur-xl" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)' }}>
        <W.div className="px-4 py-3.5 flex items-center gap-3">
          <W.button
            type="button"
            onClick={() => navigate(-1)}
            className="w-10 h-10 rounded-xl flex items-center justify-center shadow-sm border cursor-pointer transition-colors"
            style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <FiArrowLeft className="w-5 h-5" />
          </W.button>
          <W.span className="text-xl font-bold tracking-tight" style={doormeetsTextGradient}>About Infinity</W.span>
        </W.div>
      </W.header>

      <W.main className="px-5 py-6 space-y-8 max-w-5xl mx-auto">
        {/* Hero Section */}
        <W.div className="animate-item text-center">
          <W.div className="relative w-28 h-28 mx-auto mb-6">
            {/* Spinning Border */}
            <W.div
              className="absolute inset-[-3px] rounded-full opacity-70"
              style={{
                background: 'conic-gradient(from 0deg, #0F766E, #0B5C56, #D56C67, #0F766E)',
                animation: 'spin 4s linear infinite',
              }}
            />
            {/* Logo Wrapper */}
            <W.div className="absolute inset-0 rounded-full shadow-lg flex items-center justify-center overflow-hidden border p-0.5" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
              {aboutConfig.logoUrl ? (
                <W.img src={aboutConfig.logoUrl} alt="Logo" className="w-full h-full object-cover rounded-full" />
              ) : (
                <Logo className="w-full h-full object-cover rounded-full" />
              )}
            </W.div>
          </W.div>

          <W.h1 className="text-3xl font-bold tracking-tight mb-2" style={{ color: 'var(--text-primary)' }}>
            {aboutConfig.title?.includes('Infinity') ? (
              <>
                {aboutConfig.title.split('Infinity')[0]}
                <W.span style={doormeetsTextGradient}>Infinity</W.span>
                {aboutConfig.title.split('Infinity')[1]}
              </>
            ) : (
              aboutConfig.title || 'Welcome to Infinity'
            )}
          </W.h1>
          <W.p className="max-w-xs mx-auto leading-relaxed text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            {aboutConfig.subtitle}
          </W.p>
        </W.div>

        {/* Stats Row */}
        <W.div className="animate-item flex justify-between rounded-xl p-5 shadow-xs border divide-x" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
          {stats.map((stat, idx) => (
            <W.div key={idx} className="flex-1 text-center px-2">
              <W.div className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-[#0F766E] to-[#0B5C56]">
                {stat.number}
              </W.div>
              <W.div className="text-[10px] uppercase tracking-wider font-semibold mt-1" style={{ color: 'var(--text-secondary)' }}>
                {stat.label}
              </W.div>
            </W.div>
          ))}
        </W.div>

        {/* Mission Statement */}
        <W.div className="animate-item">
          <W.div className="rounded-xl p-5 border relative overflow-hidden" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
            <W.div className="absolute top-0 right-0 p-4 opacity-5">
              <FiGlobe className="w-24 h-24" style={{ color: 'var(--text-primary)' }} />
            </W.div>
            <W.h3 className="text-lg font-bold mb-2.5" style={{ color: 'var(--text-primary)' }}>Our Mission</W.h3>
            <W.p className="text-sm leading-relaxed relative z-10 font-medium" style={{ color: 'var(--text-secondary)' }}>
              {aboutConfig.mission}
            </W.p>
          </W.div>
        </W.div>

        {/* Why Choose Us Grid */}
        <W.div className="animate-item">
          <W.h3 className="text-lg font-bold mb-3 px-1" style={{ color: 'var(--text-primary)' }}>Why Choose Infinity?</W.h3>
          <W.div className="grid grid-cols-2 gap-3">
            {(aboutConfig.features || []).map((feature, index) => (
              <W.div
                key={index}
                className="rounded-xl p-3.5 shadow-xs border hover:shadow-md transition-all group"
                style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}
              >
                <W.div className="w-9 h-9 rounded-lg flex items-center justify-center mb-2.5 group-hover:scale-110 transition-transform duration-300 bg-orange-500/10">
                  {renderDynamicIcon(feature.iconName, "w-4.5 h-4.5", { stroke: 'url(#doormeets-about-gradient)' })}
                </W.div>
                <W.h4 className="text-sm font-bold mb-1" style={{ color: 'var(--text-primary)' }}>{feature.title}</W.h4>
                <W.p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{feature.description}</W.p>
              </W.div>
            ))}
          </W.div>
        </W.div>

        {/* How It Works */}
        <W.div className="animate-item">
          <W.h3 className="text-lg font-bold mb-3 px-1" style={{ color: 'var(--text-primary)' }}>How We Work</W.h3>
          <W.div className="rounded-xl p-1 shadow-xs border" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
            {(aboutConfig.steps || []).map((step, i) => (
              <W.div key={i} className="flex items-center p-3.5 border-b last:border-0 relative" style={{ borderColor: 'var(--border)' }}>
                <W.div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 mr-3.5 shadow-sm text-white font-bold text-base relative overflow-hidden">
                  <W.div className="absolute inset-0 bg-gradient-to-br from-[#0F766E] to-[#0B5C56]" />
                  <W.span className="relative z-10">{i + 1}</W.span>
                </W.div>
                <W.div className="flex-1">
                  <W.h4 className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
                    {step.title}
                    {renderDynamicIcon(step.iconName, "w-3.5 h-3.5 opacity-60")}
                  </W.h4>
                  <W.p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>{step.desc}</W.p>
                </W.div>
              </W.div>
            ))}
          </W.div>
        </W.div>

        {/* Footer Info */}
        <W.div className="animate-item text-center pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
          <W.p className="text-xs mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>Designed & Developed by</W.p>
          <W.span className="text-sm font-bold tracking-wide" style={doormeetsTextGradient}>Infinity Team</W.span>
          <W.p className="text-[10px] opacity-50 mt-4" style={{ color: 'var(--text-muted)' }}>v7.6.27 • Made with ❤️ in India</W.p>
        </W.div>
      </W.main>

      <W.style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</W.style>
    </W.div>
  );
};

export default AboutDoormeets;
