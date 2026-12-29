/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../../web/elements';
import React from 'react';
import { motion } from '../../../../../../web/motion';
import { FiArrowRight, FiRefreshCw, FiTrendingUp } from '../../../../../../web/icons';
import { themeColors } from '../../../../../theme';

const ScrapPromotionCard = ({ onClick }) => {
  return (
    <motion.div
      whileHover={{ y: -5 }}
      whileTap={{ scale: 0.98 }}
      className="mx-4 mt-6 overflow-hidden rounded-md relative cursor-pointer group shadow-xl"
      onClick={onClick}
    >
      {/* Background with Brand Mesh Gradient */}
      <W.div 
        className="absolute inset-0 z-0 transition-transform duration-700 group-hover:scale-110"
        style={{
          background: `linear-gradient(135deg, ${themeColors.brand.teal} 0%, #1a4d5e 100%)`
        }}
      />
      
      {/* Animated Decorative Circle */}
      <W.div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-20 -mt-20 blur-3xl animate-pulse" />
      <W.div className="absolute bottom-0 left-0 w-40 h-40 bg-teal-400/20 rounded-full -ml-20 -mb-20 blur-2xl transition-all duration-500 group-hover:bg-teal-400/30" />

      <W.div className="relative z-10 p-6 lg:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
        <W.div className="flex-1 text-center md:text-left">
          <W.div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-white text-xs font-bold uppercase tracking-wider mb-4 border border-white/10">
            <FiRefreshCw className="animate-spin-slow" />
            <W.span>Eco-Friendly Service</W.span>
          </W.div>
          
          <W.h2 className="text-2xl lg:text-3xl font-black text-white mb-2 leading-tight">
            Turn Your <W.span className="text-teal-300">Scrap</W.span> into <W.br className="hidden md:block" />
            Instant <W.span className="text-amber-400">Cash</W.span>
          </W.h2>
          
          <W.p className="text-teal-50/80 text-sm lg:text-base font-medium max-w-md mb-6 mx-auto md:mx-0">
            Accepting paper, plastic, metal, and electronics at best prices. We pick up directly from your doorstep.
          </W.p>

          <W.div className="flex flex-wrap items-center justify-center md:justify-start gap-4">
            <W.button
              className="px-6 py-3 bg-white rounded-xl font-bold shadow-lg hover:shadow-white/20 transition-all flex items-center gap-2 group/btn"
              style={{ color: themeColors.brand.teal }}
            >
              Sell Scrap Now
              <FiArrowRight className="transition-transform group-hover/btn:translate-x-1" />
            </W.button>
            <W.div className="flex items-center gap-2 text-white/90 text-sm font-semibold">
              <W.div className="w-8 h-8 rounded-full bg-amber-400/20 flex items-center justify-center">
                <FiTrendingUp className="text-amber-400" />
              </W.div>
              Best Market Rates
            </W.div>
          </W.div>
        </W.div>

        {/* Visual Element */}
        <W.div className="relative hidden sm:block">
          <W.div className="absolute inset-0 bg-white/5 blur-3xl rounded-full scale-110" />
          <W.div className="w-32 h-32 lg:w-40 lg:h-40 rounded-2xl bg-white/10 backdrop-blur-xl border border-white/20 flex items-center justify-center relative overflow-hidden group-hover:rotate-3 transition-transform duration-500">
             <W.div className="text-6xl lg:text-7xl drop-shadow-2xl">♻️</W.div>
             {/* Floating mini elements */}
             <W.div className="absolute top-2 left-2 animate-bounce-slow text-2xl">💰</W.div>
             <W.div className="absolute bottom-4 right-2 animate-bounce-slower text-2xl">📦</W.div>
          </W.div>
        </W.div>
      </W.div>
    </motion.div>
  );
};

export default ScrapPromotionCard;
