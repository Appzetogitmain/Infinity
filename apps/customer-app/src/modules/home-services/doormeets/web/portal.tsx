/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { useContext } from 'react';
import { LayerContext, Overlay } from './host';

const Portal = ({ children }: { children: React.ReactNode }) => {
  const layer = useContext(LayerContext);
  // fixed elements inside pin themselves to the page; anything else needs the overlay
  return layer ? <>{children}</> : <Overlay z={60}>{children}</Overlay>;
};
export const createPortal = (children: React.ReactNode, _target?: unknown) => <Portal>{children}</Portal>;
export default { createPortal };
