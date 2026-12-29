/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import { localStorage } from '../../../../../web/dom';
import React, { useState } from 'react';
import { Link, useNavigate } from '../../../../../web/router';
import { FiBell, FiChevronDown, FiMapPin, FiSearch, FiShoppingBag } from '../../../../../web/icons';
import Logo from '../../../../components/common/Logo';
import NotificationBell from '../common/NotificationBell';
import Header from '../layout/Header';
import SearchOverlay from '../../pages/Home/components/SearchOverlay';

const Navbar = ({ locationLabel = 'Select location', cartCount = 0, onSearchClick, onLocationClick }) => {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const address = localStorage.getItem('currentAddress') || locationLabel;
  const navigate = useNavigate();

  const handleSearchClick = () => {
    setIsSearchOpen(true);
    if (typeof onSearchClick === 'function') {
      onSearchClick();
    }
  };

  return (
    <>
      {/* Desktop Top Navbar (Same as Home Page Header) */}
      <W.div 
        className="hidden md:block fixed top-0 left-0 right-0 z-50 border-b shadow-[0_1px_0px_rgba(255,255,255,0.04)] w-full"
        style={{ backgroundColor: 'var(--background)', borderBottomColor: 'var(--border)' }}
      >
        <Header 
          location={address} 
          onLocationClick={onLocationClick} 
          onSearchClick={handleSearchClick} 
        />
      </W.div>

      {/* Mobile Top Navbar (Original Layout) */}
      <W.header className="md:hidden fixed top-0 left-0 right-0 z-40 border-b border-black/[0.03] bg-transparent backdrop-blur-xl w-full">
        <W.div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 w-full">
          <Link to="/user/home" className="shrink-0">
            <Logo className="h-9 w-auto" />
          </Link>

          <W.button
            type="button"
            onClick={onLocationClick}
            className="hidden md:flex items-center gap-2 rounded-2xl border px-3 py-2 text-left shadow-sm transition-all"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--card-bg)' }}
          >
            <FiMapPin style={{ color: 'var(--text-primary)' }} />
            <W.div className="min-w-0">
              <W.div className="text-[10px] uppercase tracking-[0.2em] font-normal" style={{ color: 'var(--text-muted)' }}>Location</W.div>
              <W.div className="flex items-center gap-1 text-xs font-normal truncate max-w-44" style={{ color: 'var(--text-primary)' }}>
                <W.span className="truncate">{locationLabel}</W.span>
                <FiChevronDown style={{ color: 'var(--text-muted)' }} />
              </W.div>
            </W.div>
          </W.button>

          <W.div className="flex items-center gap-2 shrink-0 ml-auto">
            <NotificationBell />
            <Link id="nav-cart-icon" to="/user/cart" className="relative rounded-2xl border p-3 shadow-sm transition-all" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--card-bg)' }}>
              <FiShoppingBag style={{ color: 'var(--text-primary)' }} />
              {cartCount > 0 ? (
                <W.span className="absolute -right-1 -top-1 min-w-5 h-5 rounded-full px-1 text-[10px] font-black leading-5 text-white text-center" style={{ backgroundColor: 'var(--primary)' }}>
                  {cartCount}
                </W.span>
              ) : null}
            </Link>
          </W.div>
        </W.div>
      </W.header>

      {/* Search Overlay */}
      <SearchOverlay 
        isOpen={isSearchOpen} 
        onClose={() => setIsSearchOpen(false)} 
      />
    </>
  );
};

export default Navbar;
