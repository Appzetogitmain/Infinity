/* eslint-disable */
// @ts-nocheck -- used by the screen files of Doormeets, which have no types
import { W } from '../../../web/elements';
import React from 'react';

const Block = ({ className }) => <W.div className={`animate-pulse ${className}`} style={{ backgroundColor: '#EEF1F4' }} />;

/** The first page while its content comes: the search line, a banner and the boxes of the categories. */
export const HomeSkeleton = () => (
  <W.div className="w-full min-h-[85vh] px-3 pt-4 pb-24" style={{ backgroundColor: 'var(--background)' }}>
    <Block className="h-10 w-full rounded-xl mb-4" />
    <Block className="h-20 w-full rounded-xl mb-6" />
    <Block className="h-5 w-40 rounded mb-4" />
    <W.div className="grid grid-cols-3 gap-3">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
        <W.div key={i} className="mb-3">
          <Block className="h-28 w-full rounded-lg mb-2" />
          <Block className="h-3 w-full rounded" />
        </W.div>
      ))}
    </W.div>
  </W.div>
);

/** A page while its content comes. It keeps the name it has in the screen files, but shows no logo any more. */
const LogoLoader = ({ fullScreen = false, inline = false }) =>
  inline ? (
    <Block className="h-4 w-16 rounded" />
  ) : (
    <W.div className={fullScreen ? 'fixed inset-0 z-[100] px-4 pt-4' : 'w-full px-4 pt-4 pb-20'} style={{ backgroundColor: 'var(--background)' }}>
      <Block className="h-6 w-40 rounded mb-5" />
      {[1, 2, 3].map((i) => (
        <W.div key={i} className="mb-6">
          <Block className="h-28 w-full rounded-xl mb-3" />
          <Block className="h-4 w-48 rounded mb-2" />
          <Block className="h-3 w-32 rounded" />
        </W.div>
      ))}
    </W.div>
  );

export default LogoLoader;
