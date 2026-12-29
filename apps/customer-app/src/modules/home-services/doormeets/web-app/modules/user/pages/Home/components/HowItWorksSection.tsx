/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../../web/elements';
import React from 'react';
import { motion } from '../../../../../../web/motion';

const HowItWorksSection = ({ title = 'How it works', steps = [] }) => {
  if (!steps || steps.length === 0) return null;

  return (
    <W.div className="w-full px-4 mt-6 mb-8">
      {title && (
        <W.h2 className="text-[15.5px] md:text-[22px] font-medium md:font-extrabold tracking-tight leading-[1.2] mb-4 px-1" style={{ color: 'var(--text-primary)' }}>
          {title}
        </W.h2>
      )}
      <W.div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {steps.map((step, index) => (
          <motion.div
            key={step.id || index}
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: index * 0.1, duration: 0.5 }}
            className="flex items-start gap-3 p-3 rounded-2xl border shadow-sm"
            style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}
          >
            <W.div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-lg font-bold" style={{ backgroundColor: 'rgba(15, 118, 110, 0.08)', color: '#0F766E' }}>
              {step.icon || (index + 1)}
            </W.div>
            <W.div className="flex flex-col mt-0.5 min-w-0">
              <W.span className="text-[11px] font-extrabold tracking-tight truncate" style={{ color: 'var(--text-primary)' }}>
                {index + 1}. {step.title}
              </W.span>
              {step.description && (
                <W.span className="text-[9.5px] font-semibold mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                  {step.description}
                </W.span>
              )}
            </W.div>
          </motion.div>
        ))}
      </W.div>
    </W.div>
  );
};

export default HowItWorksSection;
