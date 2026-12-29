/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../web/elements';
import React, { forwardRef } from 'react';

/**
 * Infinity Logo Component
 * Uses /cleaning-expert-logo.png from public/ folder
 * Usage: <Logo className="h-12 w-auto" />
 */
const Logo = forwardRef(({ className = "h-12 w-auto", iconOnly = false, ...props }, ref) => {
  return (
    <W.img
      ref={ref}
      src="/infinity-logo.png"
      alt="Infinity"
      className={className}
      {...props}
    />
  );
});

Logo.displayName = 'Logo';

export default Logo;
