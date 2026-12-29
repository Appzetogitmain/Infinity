/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { useContext, useEffect } from 'react';
import { HostContext } from '../host';

const PullToRefresh = ({ onRefresh, children, disabled }: any) => {
  const host = useContext(HostContext);
  useEffect(() => {
    host.refresh = disabled ? undefined : onRefresh;
    host.onRefreshChange();
    return () => { host.refresh = undefined; };
  }, [host, onRefresh, disabled]);
  return <>{children}</>;
};
export default PullToRefresh;
