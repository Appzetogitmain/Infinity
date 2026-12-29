/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { LayoutContext } from './host';
import { useCss } from './elements';

export const Autoplay = {}; export const Pagination = {}; export const Navigation = {};
export const SwiperSlide = ({ children }: any) => <>{children}</>;

// swiper: one slide per view, autoplay and bullets
export const Swiper = ({ children, className, style, autoplay, pagination, spaceBetween = 0 }: any) => {
  const { css } = useCss('div', { className, style });
  const slides = React.Children.toArray(children).filter(Boolean) as any[];
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const ref = useRef<any>(null);
  const step = width + spaceBetween;
  useEffect(() => {
    if (!autoplay || slides.length < 2 || !width) return;
    const t = setTimeout(() => { const next = (index + 1) % slides.length; ref.current?.scrollTo({ x: next * step, animated: true }); setIndex(next); }, autoplay.delay ?? 3000);
    return () => clearTimeout(t);
  }, [index, width, slides.length, autoplay, step]);
  return (
    <View style={[css.view, css.view.height === undefined && css.view.aspectRatio === undefined ? { aspectRatio: 2.5 } : null]} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView ref={ref} horizontal snapToInterval={step || undefined} decelerationRate="fast" showsHorizontalScrollIndicator={false} nestedScrollEnabled contentContainerStyle={{ gap: spaceBetween }} onMomentumScrollEnd={e => step && setIndex(Math.round(e.nativeEvent.contentOffset.x / step))}>
        {slides.map((s, i) => <View key={i} style={{ width: width || 1, height: '100%' }}><LayoutContext.Provider value="block">{s.props.children}</LayoutContext.Provider></View>)}
      </ScrollView>
      {pagination && slides.length > 1 && (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
          {slides.map((_, i) => <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === index ? '#2874f0' : 'rgba(0,0,0,0.2)' }} />)}
        </View>
      )}
    </View>
  );
};
