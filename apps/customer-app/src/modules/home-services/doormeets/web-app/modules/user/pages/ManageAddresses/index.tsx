/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import { localStorage } from '../../../../../web/dom';
import React, { useState, useEffect } from 'react';
import { useNavigate } from '../../../../../web/router';
import { toast } from '../../../../../web/toast';
import { FiArrowLeft, FiPlus, FiMoreVertical, FiEdit2, FiTrash2, FiMapPin, FiNavigation } from '../../../../../web/icons';
import AddressSelectionModal from '../Checkout/components/AddressSelectionModal';
import { userAuthService } from '../../../../services/authService';
import { apiCache } from '../../../../utils/apiCache';
import { addressHelper } from '../../../../utils/addressHelper';

import { z } from "zod";

// Zod schema for Address validation
const addressSchema = z.object({
  addressLine1: z.string().trim().min(1, "Please enter address").min(5, "Address location is too short"),
  addressLine2: z.string().optional(), // House Number
  city: z.string().trim().min(1, "Please enter city"),
  state: z.string().trim().min(1, "Please enter state"),
  pincode: z.string().trim().min(1, "Please enter pincode").regex(/^\d{6}$/, "Please enter a valid 6-digit pincode"),
});

const ManageAddresses = () => {
  const navigate = useNavigate();

  // Initialize addresses from profile cache or localStorage instantly
  const [addresses, setAddresses] = useState(() => {
    const cached = apiCache.getStale('user:profile');
    if (cached?.addresses) return cached.addresses;
    try {
      const stored = localStorage.getItem('userData');
      if (stored) {
        const u = JSON.parse(stored);
        return u.addresses || [];
      }
    } catch {}
    return [];
  });
  // Only show loader if truly no address data cached
  const [loading, setLoading] = useState(() => {
    const cached = apiCache.getStale('user:profile');
    if (cached?.addresses) return false;
    try {
      const stored = localStorage.getItem('userData');
      if (stored) {
        const u = JSON.parse(stored);
        return !u.addresses;
      }
    } catch {}
    return true;
  });
  const [showAddModal, setShowAddModal] = useState(false);
  const [showMenu, setShowMenu] = useState(null);
  const [editingAddress, setEditingAddress] = useState(null);
  const [houseNumber, setHouseNumber] = useState('');

  // Fetch addresses on mount
  useEffect(() => {
    fetchAddresses();
  }, []);

  const fetchAddresses = async () => {
    try {
      // Don't show loader if we already have addresses from cache
      const hasStale = apiCache.getStale('user:profile');
      if (!hasStale) setLoading(true);

      const response = await userAuthService.getProfile();
      if (response.success && response.user?.addresses) {
        setAddresses(response.user.addresses);
        addressHelper.set(response.user.addresses);
        const freshProfile = {
          id: response.user.id || response.user._id,
          name: response.user.name || '',
          phone: response.user.phone || '',
          email: response.user.email || '',
          profilePhoto: response.user.profilePhoto || '',
          walletBalance: response.user.wallet?.balance ?? 0,
          plans: response.user.plans,
          addresses: response.user.addresses,
          hasPasscode: Boolean(response.user.hasPasscode)
        };
        apiCache.set('user:profile', freshProfile, 60);
        try { localStorage.setItem('userData', JSON.stringify(response.user)); } catch {}
      }
    } catch (error) {
      toast.error('Failed to load addresses');
    } finally {
      setLoading(false);
    }
  };


  const handleAddAddress = () => {
    setEditingAddress(null);
    setHouseNumber('');
    setShowAddModal(true);
  };

  const handleEdit = (address) => {
    setEditingAddress(address);
    setHouseNumber(address.addressLine2 || '');
    setShowMenu(null);
    setShowAddModal(true);
  };

  const handleCloseModal = () => {
    setShowAddModal(false);
    setEditingAddress(null);
    setHouseNumber('');
  };

  const getComponent = (components, type) => {
    return components?.find(c => c.types.includes(type))?.long_name || '';
  };

  const handleSaveAddress = async (savedHouseNumber, locationObj) => {
    try {
      if (!locationObj) {
        toast.error('Please select a location on the map');
        return;
      }

      // Extract details
      const components = locationObj.components || [];
      const city = getComponent(components, 'locality') || getComponent(components, 'administrative_area_level_2') || '';
      const state = getComponent(components, 'administrative_area_level_1') || '';
      const pincode = getComponent(components, 'postal_code') || '';

      // Zod Validation Preparation
      const addressData = {
        addressLine1: locationObj.address,
        addressLine2: savedHouseNumber,
        city,
        state,
        pincode
      };

      const validationResult = addressSchema.safeParse(addressData);
      if (!validationResult.success) {
        toast.error(validationResult.error.errors[0].message);
        return;
      }

      const newAddress = {
        type: 'home', // Default type
        ...addressData,
        lat: locationObj.lat,
        lng: locationObj.lng,
        isDefault: editingAddress ? editingAddress.isDefault : addresses.length === 0
      };

      let updatedAddresses;
      if (editingAddress) {
        updatedAddresses = addresses.map(addr => 
          (addr._id || addr.id) === (editingAddress._id || editingAddress.id)
            ? { ...addr, ...newAddress }
            : addr
        );
      } else {
        updatedAddresses = [...addresses, newAddress];
      }

      // Call API
      toast.loading('Saving address...');
      const response = await userAuthService.updateProfile({ addresses: updatedAddresses });
      toast.dismiss();

      if (response.success) {
        const latest = response.user.addresses || updatedAddresses;
        setAddresses(latest);
        addressHelper.set(latest);
        toast.success(editingAddress ? 'Address updated!' : 'Address added!');
        handleCloseModal();
      } else {
        toast.error(response.message || 'Failed to save address');
      }

    } catch (error) {
      console.error('[Save Address Error]:', error);
      toast.dismiss();
      toast.error('Something went wrong');
    }
  };

  const handleDelete = async (addressId) => {
    try {
      const updatedAddresses = addresses.filter(addr => (addr._id || addr.id) !== addressId);

      toast.loading('Deleting address...');
      const response = await userAuthService.updateProfile({ addresses: updatedAddresses });
      toast.dismiss();

      if (response.success) {
        const latest = response.user.addresses || updatedAddresses;
        setAddresses(latest);
        addressHelper.set(latest);
        setShowMenu(null);
        toast.success('Address deleted successfully!');
      } else {
        toast.error('Failed to delete address');
      }
    } catch (error) {
      toast.dismiss();
      toast.error('Failed to delete address');
    }
  };

  const handleSetDefault = async (addressId) => {
    try {
      const updatedAddresses = addresses.map(addr => ({
        ...addr,
        isDefault: (addr._id || addr.id) === addressId
      }));

      toast.loading('Setting default address...');
      const response = await userAuthService.updateProfile({ addresses: updatedAddresses });
      toast.dismiss();

      if (response.success) {
        const latest = response.user.addresses || updatedAddresses;
        setAddresses(latest);
        addressHelper.set(latest);
        setShowMenu(null);
        toast.success('Default address updated!');
      } else {
        toast.error('Failed to update default address');
      }
    } catch (error) {
      toast.dismiss();
      toast.error('Something went wrong');
    }
  };

  const handleMenuToggle = (addressId) => {
    setShowMenu(showMenu === addressId ? null : addressId);
  };

  // Helper to format address for display
  const formatAddress = (addr) => {
    const parts = [
      addr.addressLine2,
      addr.addressLine1,
      addr.city,
      addr.state,
      addr.pincode
    ].filter(Boolean);
    return parts.join(', ');
  };

  return (
    <W.div className="min-h-screen bg-light-bg pb-4">
      {/* Header */}
      <W.header className="bg-transparent border-b border-border-color sticky top-0 z-30 w-full">
        <W.div className="max-w-5xl mx-auto px-4 pt-4 pb-3 flex items-center justify-between">
          <W.div className="flex items-center gap-3">
            <W.button
              onClick={() => navigate(-1)}
              className="p-2 hover:bg-gray-800/10 rounded-full transition-colors"
            >
              <FiArrowLeft className="w-5 h-5 text-dark-text" />
            </W.button>
            <W.h1 className="text-xl font-bold text-dark-text">Manage Addresses</W.h1>
          </W.div>
        </W.div>
      </W.header>

      <W.main className="max-w-5xl mx-auto px-4 py-4">


        {/* Saved Addresses Section */}
        <W.div className="flex items-center justify-between mb-3">
          <W.h2 className="text-sm font-bold text-secondary-text uppercase tracking-wider">Saved Addresses</W.h2>
          <W.button
            onClick={handleAddAddress}
            className="flex items-center gap-1.5 text-sm font-bold text-purple-600 cursor-pointer"
          >
            <FiPlus className="w-4 h-4" />
            Add Address
          </W.button>
        </W.div>

        {/* Loading State */}
        {loading && addresses.length === 0 && (
          <W.div className="py-10 text-center">
            <W.div className="w-8 h-8 border-4 border-border-color border-t-purple-600 rounded-full animate-spin mx-auto mb-3"></W.div>
            <W.p className="text-sm text-secondary-text">Loading your addresses...</W.p>
          </W.div>
        )}
 
        {/* Empty State */}
        {!loading && addresses.length === 0 && (
          <W.div className="py-10 text-center bg-card-bg rounded-md border-2 border-dashed border-border-color">
            <FiMapPin className="w-12 h-12 text-secondary-text mx-auto mb-2" />
            <W.p className="text-sm text-secondary-text font-medium">No saved addresses yet</W.p>
          </W.div>
        )}

        {/* Address List */}
        <W.div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {addresses.map((address) => (
            <W.div
              key={address._id || address.id}
              className="bg-card-bg border border-border-color rounded-md p-4 relative"
            >
              {/* Menu Button */}
              <W.button
                onClick={() => handleMenuToggle(address._id || address.id)}
                className="absolute top-4 right-4 p-2 hover:bg-gray-800/10 rounded-full transition-colors cursor-pointer"
              >
                <FiMoreVertical className="w-5 h-5 text-secondary-text" />
              </W.button>
 
              {/* Menu Dropdown */}
              {showMenu === (address._id || address.id) && (
                <W.div className="absolute top-12 right-4 bg-card-bg border border-border-color rounded-md shadow-lg z-10 min-w-[120px]">
                  <W.button
                    onClick={() => handleEdit(address)}
                    className="w-full flex items-center gap-2 px-4 py-2 hover:bg-gray-800/10 transition-colors text-left cursor-pointer"
                  >
                    <FiEdit2 className="w-4 h-4 text-secondary-text" />
                    <W.span className="text-sm text-dark-text">Edit</W.span>
                  </W.button>
                  <W.button
                    onClick={() => handleDelete(address._id || address.id)}
                    className="w-full flex items-center gap-2 px-4 py-2 hover:bg-gray-800/10 transition-colors text-left text-red-600 cursor-pointer"
                  >
                    <FiTrash2 className="w-4 h-4" />
                    <W.span className="text-sm">Delete</W.span>
                  </W.button>
                  {!address.isDefault && (
                    <W.button
                      onClick={() => handleSetDefault(address._id || address.id)}
                      className="w-full flex items-center gap-2 px-4 py-2 hover:bg-gray-800/10 transition-colors text-left text-teal-600 cursor-pointer font-semibold border-t border-border-color"
                    >
                      <FiMapPin className="w-4 h-4" />
                      <W.span className="text-sm">Set Default</W.span>
                    </W.button>
                  )}
                </W.div>
              )}

              {/* Address Content */}
              <W.div className="pr-12">
                <W.div className="flex items-center gap-2 mb-2">
                  <W.span className="px-2 py-0.5 bg-gray-500/10 rounded-md text-xs font-bold uppercase text-secondary-text">
                    {address.type || 'HOME'}
                  </W.span>
                  {address.isDefault && (
                    <W.span className="px-2 py-0.5 bg-green-500/10 rounded-md text-xs font-bold uppercase text-green-700">
                      Default
                    </W.span>
                  )}
                </W.div>
                <W.p className="text-sm text-dark-text mb-2 leading-relaxed font-medium">
                  {/* Combined line 1 & 2 for title-like display if needed, or just full address */}
                  {address.addressLine2 ? `${address.addressLine2}, ` : ''}{address.addressLine1}
                </W.p>
                <W.p className="text-xs text-secondary-text">
                  {address.city}, {address.state} - {address.pincode}
                </W.p>
              </W.div>
            </W.div>
          ))}
        </W.div>
      </W.main>

      {/* Address Selection Modal (Reuse from Checkout) */}
      <AddressSelectionModal
        isOpen={showAddModal}
        onClose={handleCloseModal}
        houseNumber={houseNumber}
        onHouseNumberChange={setHouseNumber}
        onSave={handleSaveAddress}
      />

      {/* Close menu when clicking outside */}
      {showMenu && (
        <W.div
          className="fixed inset-0 z-0"
          onClick={() => setShowMenu(null)}
        />
      )}
    </W.div>
  );
};

export default ManageAddresses;

