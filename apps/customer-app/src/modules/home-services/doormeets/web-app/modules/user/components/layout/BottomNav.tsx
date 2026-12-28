/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import { document, MutationObserver, window, localStorage, sessionStorage } from '../../../../../web/dom';
import React, { useRef, useEffect, useState, useMemo } from 'react';
import { useNavigate, useLocation } from '../../../../../web/router';
import { FiHome, FiGift, FiShoppingCart, FiUser, FiTrash2, FiCalendar, FiShoppingBag, FiGrid } from '../../../../../web/icons';
import { HiHome, HiGift, HiShoppingCart, HiUser, HiTrash, HiCalendar, HiViewGrid } from '../../../../../web/icons';
import { FaHardHat } from '../../../../../web/icons';
import { motion, AnimatePresence } from '../../../../../web/motion';
import { useCart } from '../../../../context/CartContext';

// Colorful theme for each nav item
const navItemColors = {
  home: {
    primary: '#0F766E', // Orange
    gradient: 'linear-gradient(135deg, #0F766E 0%, #0B5C56 100%)',
    bg: 'rgba(255, 159, 69, 0.1)',
    shadow: 'rgba(255, 159, 69, 0.4)'
  },
  categories: {
    primary: '#0F766E', // Orange
    gradient: 'linear-gradient(135deg, #0F766E 0%, #0B5C56 100%)',
    bg: 'rgba(255, 159, 69, 0.1)',
    shadow: 'rgba(255, 159, 69, 0.4)'
  },
  bookings: {
    primary: '#0F766E', // Orange
    gradient: 'linear-gradient(135deg, #0F766E 0%, #0B5C56 100%)',
    bg: 'rgba(255, 159, 69, 0.1)',
    shadow: 'rgba(255, 159, 69, 0.4)'
  },
  scrap: {
    primary: '#0F766E', // Orange
    gradient: 'linear-gradient(135deg, #0F766E 0%, #0B5C56 100%)',
    bg: 'rgba(255, 159, 69, 0.1)',
    shadow: 'rgba(255, 159, 69, 0.4)'
  },
  cart: {
    primary: '#0F766E', // Orange
    gradient: 'linear-gradient(135deg, #0F766E 0%, #0B5C56 100%)',
    bg: 'rgba(255, 159, 69, 0.1)',
    shadow: 'rgba(255, 159, 69, 0.4)'
  },
  account: {
    primary: '#0F766E', // Orange
    gradient: 'linear-gradient(135deg, #0F766E 0%, #0B5C56 100%)',
    bg: 'rgba(255, 159, 69, 0.1)',
    shadow: 'rgba(255, 159, 69, 0.4)'
  },
};

const BottomNav = React.memo(() => {
  const navigate = useNavigate();
  const location = useLocation();
  const navRef = useRef(null);
  const { cartCount } = useCart();
  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0 });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  // Detect open modals or body lock
  useEffect(() => {
    const checkModalState = () => {
      const isLocked = document.body.style.overflow === 'hidden' || document.body.style.position === 'fixed';
      const hasBackdrop = !!document.querySelector('.fixed.inset-0.z-50, .fixed.inset-0.z-\\[50\\]');
      setIsModalOpen(isLocked || hasBackdrop);
    };

    checkModalState();
    const observer = new MutationObserver(checkModalState);
    observer.observe(document.body, { attributes: true, attributeFilter: ['style', 'class'], childList: true, subtree: true });

    return () => observer.disconnect();
  }, []);

  // Detect mobile keyboard opening/closing via visualViewport or focus events
  useEffect(() => {
    const handleFocus = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        setIsKeyboardVisible(true);
      }
    };
    const handleBlur = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        setIsKeyboardVisible(false);
      }
    };

    const handleResize = () => {
      if (window.visualViewport) {
        const isKeyboard = window.visualViewport.height < window.innerHeight * 0.85;
        setIsKeyboardVisible(isKeyboard);
      }
    };

    window.addEventListener('focusin', handleFocus);
    window.addEventListener('focusout', handleBlur);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleResize);
    }

    return () => {
      window.removeEventListener('focusin', handleFocus);
      window.removeEventListener('focusout', handleBlur);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleResize);
      }
    };
  }, []);

  const isLoggedIn = !!(localStorage.getItem('accessToken') || sessionStorage.getItem('accessToken'));

  const navItems = useMemo(() => [
    { id: 'home', label: 'Home', icon: FiHome, filledIcon: HiHome, path: '/user/home' },
    // { id: 'categories', label: 'Category', icon: FiGrid, filledIcon: HiViewGrid, path: '/user/categories' },
    { id: 'bookings', label: 'Bookings', icon: FiCalendar, filledIcon: HiCalendar, path: '/user/my-bookings' },
    { id: 'cart', label: 'Cart', icon: FiShoppingCart, filledIcon: HiShoppingCart, path: '/user/cart', isCart: true },
    { id: 'account', label: isLoggedIn ? 'Account' : 'Login', icon: FiUser, filledIcon: HiUser, path: '/user/account' },
  ], [isLoggedIn]);

  const getActiveTab = () => {
    if (location.pathname === '/user/home' || location.pathname === '/user/home/') return 'home';
    if (location.pathname === '/user/categories') return 'categories';
    if (location.pathname === '/user/my-bookings') return 'bookings';
    if (location.pathname === '/user/cart') return 'cart';
    if (location.pathname === '/user/account') return 'account';
    return 'home';
  };

  const activeTab = getActiveTab();
  const activeIndex = navItems.findIndex(item => item.id === activeTab);
  const activeColor = navItemColors[activeTab];



  // Update indicator position when active tab changes
  useEffect(() => {
    if (navRef.current) {
      const buttons = navRef.current.querySelectorAll('button');
      if (buttons[activeIndex]) {
        const button = buttons[activeIndex];
        const navRect = navRef.current.getBoundingClientRect();
        const buttonRect = button.getBoundingClientRect();

        setIndicatorStyle({
          left: buttonRect.left - navRect.left + (buttonRect.width / 2) - 16, // Center the 32px indicator
          width: 32
        });
      }
    }
  }, [activeIndex, activeTab]);

  const handleTabClick = (path) => {
    navigate(path);
  };

  if (isKeyboardVisible || isModalOpen) {
    return null;
  }

  return (
    <W.nav
      className="fixed bottom-0 left-0 right-0 z-40 w-full lg:hidden"
      style={{
        WebkitBackfaceVisibility: 'hidden',
      }}
    >
      <W.div
        className="w-full pt-2 px-4 rounded-t-[20px]"
        style={{
          background: 'var(--background)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          boxShadow: '0 -4px 30px rgba(0, 0, 0, 0.15)',
          borderTop: '1px solid var(--border)',
          // Shared bottom-bar gap (see --bottom-bar-pb in index.css): 10px, or the gesture/nav bar height if larger
          paddingBottom: 'var(--bottom-bar-pb)',
        }}
      >
        <W.div ref={navRef} className="flex items-center justify-between w-full max-w-md mx-auto relative px-2">
          {navItems.map((item) => {
            const IconComponent = activeTab === item.id ? item.filledIcon : item.icon;
            const isActive = activeTab === item.id;

            return (
              <motion.button
                key={item.id}
                onClick={() => handleTabClick(item.path)}
                whileTap={{ scale: 0.95 }}
                className={`flex items-center justify-center transition-all duration-300 relative cursor-pointer ${
                  isActive
                    ? 'bg-[#0F766E] text-white h-10 px-3.5 rounded-full flex-1 max-w-[135px]'
                    : 'w-10 h-10 rounded-full flex-shrink-0'
                }`}
                style={isActive ? {} : {
                  backgroundColor: 'rgba(15, 118, 110,0.12)',
                  color: 'var(--primary)',
                }}
              >
                <W.div className="flex items-center gap-1.5">
                  <W.div className="relative">
                    <IconComponent className="w-5 h-5" />
                    {item.isCart && cartCount > 0 && (
                      <W.span
                        className={`absolute -top-2 -right-3 bg-red-500 text-white text-[9px] font-bold rounded-full min-w-[16px] h-[16px] flex items-center justify-center border-2 ${
                          isActive ? 'border-[#0F766E]' : 'border-white'
                        }`}
                      >
                        {cartCount > 9 ? '9+' : cartCount}
                      </W.span>
                    )}
                  </W.div>
                  {isActive && (
                    <W.span className="text-xs font-semibold whitespace-nowrap">
                      {item.id === 'cart' ? 'My cart' : item.id === 'account' ? 'Profile' : item.label}
                    </W.span>
                  )}
                </W.div>
              </motion.button>
            );
          })}
        </W.div>
      </W.div>
    </W.nav>
  );
});

BottomNav.displayName = 'BottomNav';

export default BottomNav;
