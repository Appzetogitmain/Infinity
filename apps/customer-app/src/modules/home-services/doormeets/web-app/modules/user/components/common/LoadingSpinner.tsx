/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React from 'react';
import { FiLoader } from '../../../../../web/icons';
import { themeColors } from '../../../../theme';

import LogoLoader from '../../../../components/common/LogoLoader';

const LoadingSpinner = ({ fullScreen = true, message = 'Loading...' }) => {
  if (fullScreen) {
    return <LogoLoader />;
  }

  return <LogoLoader fullScreen={false} size="w-16 h-16" />;
};

export default LoadingSpinner;
