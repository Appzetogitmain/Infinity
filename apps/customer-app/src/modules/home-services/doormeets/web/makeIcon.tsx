/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React from 'react';
import { IconView, sameIcon } from './elements';

export const makeIcon = (data: any, name: string) => {
  const Icon = React.memo((props: any) => <IconView data={data} props={props} />, sameIcon);
  (Icon as any).__icon = name;
  return Icon;
};
