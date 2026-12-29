/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../../web/elements';
import React, { useState, useEffect } from 'react';
import { FiSearch } from '../../../../../../web/icons';
import { themeColors } from '../../../../../theme';

const SearchBar = ({ onInputClick }) => {
  const [displayedText, setDisplayedText] = useState('');
  const [isTyping, setIsTyping] = useState(true);
  const [currentServiceIndex, setCurrentServiceIndex] = useState(0);

  const serviceNames = [
    'Facial',
    'AC service',
    'Washing machine',
    'Cooler repair',
    'RO installation',
    'Microwave repair',
    'Geyser repair',
    'Bathroom appliance'
  ];

  useEffect(() => {
    let timer;
    const currentFullText = serviceNames[currentServiceIndex];

    if (isTyping) {
      if (displayedText.length < currentFullText.length) {
        timer = setTimeout(() => {
          setDisplayedText(currentFullText.slice(0, displayedText.length + 1));
        }, 150);
      } else {
        timer = setTimeout(() => setIsTyping(false), 2000);
      }
    } else {
      if (displayedText.length > 0) {
        timer = setTimeout(() => {
          setDisplayedText(currentFullText.slice(0, displayedText.length - 1));
        }, 100);
      } else {
        setCurrentServiceIndex((prev) => (prev + 1) % serviceNames.length);
        setIsTyping(true);
      }
    }

    return () => clearTimeout(timer);
  }, [displayedText, isTyping, currentServiceIndex]);

  return (
    <W.div className="flex items-center w-full min-w-0">
      <W.div className="flex-1 min-w-0 relative cursor-pointer" onClick={onInputClick}>
        <W.div className="relative w-full group">
          {/* Search icon */}
          <W.div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none z-10">
            <FiSearch
              className="w-[20px] h-[20px] text-gray-500 transition-colors duration-300"
            />
          </W.div>

          {/* Simulated Input */}
          <W.div
            className="w-full pl-11 pr-4 py-3 rounded-md border transition-all duration-300 flex items-center h-[46px] overflow-hidden"
            style={{
              backgroundColor: 'var(--card-bg)',
              borderColor: 'var(--border)'
            }}
          >
            {/* Placeholder text with typing animation */}
            <W.span
              className="text-sm md:text-[15.5px] tracking-normal font-normal flex items-center whitespace-nowrap overflow-hidden w-full"
              style={{ color: 'var(--text-muted)' }}
            >
              Search for&nbsp;<W.span className="font-normal" style={{ color: 'var(--text-secondary)' }}>'{displayedText.trimEnd()}'</W.span>
              <W.span className="animate-pulse ml-0.5 font-light" style={{ color: 'var(--text-muted)' }}>|</W.span>
            </W.span>
          </W.div>
        </W.div>
      </W.div>
    </W.div>
  );
};

export default SearchBar;
