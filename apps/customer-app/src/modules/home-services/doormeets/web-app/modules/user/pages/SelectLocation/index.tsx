/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import { localStorage, sessionStorage, navigator, fetch, env } from '../../../../../web/dom';
import React, { useState, useEffect } from 'react';
import { useNavigate } from '../../../../../web/router';
import { FiArrowLeft, FiSearch, FiMapPin, FiHome, FiBriefcase, FiBookmark, FiCheck, FiX, FiNavigation } from '../../../../../web/icons';
import { Autocomplete, useJsApiLoader } from '../../../../../web/maps';
import { themeColors } from '../../../../theme';
import LocationPicker from '../Checkout/components/LocationPicker';
import { useCity } from '../../../../context/CityContext';
import { toast } from '../../../../../web/toast';
import { addressHelper } from '../../../../utils/addressHelper';
import { biasAutocomplete, savedSearchCenter, savedZoneName } from '../../../../utils/placesBias';

const libraries = ['places', 'geometry'];

const SelectLocationPage = () => {
  const navigate = useNavigate();
  const { currentCity, cities, selectCity } = useCity();

  const [selectedLocation, setSelectedLocation] = useState(null);
  const [mapAddress, setMapAddress] = useState(localStorage.getItem('currentAddress') || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [houseNumber, setHouseNumber] = useState('');
  const [autocomplete, setAutocomplete] = useState(null);
  const [savedAddresses] = useState(() => addressHelper.getCached());
  const [nearZone] = useState(() => savedZoneName());

  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: env.VITE_GOOGLE_MAPS_API_KEY,
    libraries
  });

  const handleLocationSelect = (location) => {
    setSelectedLocation(location);
    setMapAddress(location.address);
    setSearchQuery(location.address);
  };

  const onPlaceChanged = () => {
    if (autocomplete !== null) {
      const place = autocomplete.getPlace();
      if (place.geometry) {
        const location = {
          lat: place.geometry.location.lat(),
          lng: place.geometry.location.lng(),
          address: place.formatted_address,
          components: place.address_components
        };
        setSelectedLocation(location);
        setMapAddress(place.formatted_address);
        setSearchQuery(place.formatted_address);
      }
    }
  };

  const onAutocompleteLoad = (autocompleteInstance) => {
    setAutocomplete(autocompleteInstance);
  };

  // Look around the customer first: the pin they have moved to, else where they were last. Without
  // this Google answers for the whole country and nearby colonies never make the list.
  useEffect(() => {
    const center = (selectedLocation?.lat && selectedLocation?.lng)
      ? { lat: selectedLocation.lat, lng: selectedLocation.lng }
      : savedSearchCenter();
    biasAutocomplete(autocomplete, center);
  }, [autocomplete, selectedLocation]);

  const handleSaveAndApply = async (selectedHouseNum = houseNumber, locObj = selectedLocation) => {
    const targetLoc = locObj || { address: mapAddress };
    const newAddress = targetLoc.address || mapAddress;

    if (!newAddress) {
      toast.error('Please select a location on map or search address');
      return;
    }

    // 1. Save Address String & Coordinates
    localStorage.setItem('currentAddress', newAddress);
    if (targetLoc.lat && targetLoc.lng) {
      localStorage.setItem('user_lat', targetLoc.lat);
      localStorage.setItem('user_lng', targetLoc.lng);

      // 2. Fetch matching Zone via backend Point-in-Polygon check
      try {
        const { zoneService } = await (async () => require('../../../../services/catalogService'))();
        const res = await zoneService.resolveByCoordinates(targetLoc.lat, targetLoc.lng);
        const { apiCache } = await (async () => require('../../../../utils/apiCache'))();
        apiCache.invalidatePrefix('public:');

        if (res.success && res.zone && res.zone.id) {
          localStorage.setItem('user_zone_id', res.zone.id);
          localStorage.setItem('user_zone_name', res.zone.name);
          localStorage.removeItem('nearest_zone_info');
          if (res.zone.isComingSoon || res.isComingSoon) {
            localStorage.setItem('user_zone_coming_soon', 'true');
            toast(`Zone: ${res.zone.name} (Coming Soon)`, { icon: '🚀' });
          } else {
            localStorage.removeItem('user_zone_coming_soon');
            toast.success(`Active Zone: ${res.zone.name}`);
          }
        } else {
          localStorage.removeItem('user_zone_id');
          localStorage.removeItem('user_zone_name');
          localStorage.removeItem('user_zone_coming_soon');
          // Store nearest zone info for "Not in Zone" UI
          if (res.nearestZone) {
            localStorage.setItem('nearest_zone_info', JSON.stringify(res.nearestZone));
          } else {
            localStorage.removeItem('nearest_zone_info');
          }
        }
      } catch (err) {
        console.error('Failed to resolve zone:', err);
      }
    }

    // Remove legacy city storage keys to guarantee city is fully removed
    localStorage.removeItem('currentCity');
    localStorage.removeItem('selectedCityId');

    // Persist this as a saved address and make it the default one — so it survives for next time
    // (shows up in "Choose from Saved Addresses") and, being the new default, moves the signed-in
    // user's CRM zone / IVR line to match too, same as changing default address in Manage Addresses.
    if (targetLoc.lat && targetLoc.lng) {
      await saveAsDefaultAddress(targetLoc.lat, targetLoc.lng, newAddress, selectedHouseNum);
    }

    toast.success('Location updated successfully!');
    navigate('/user/home');
  };

  const saveAsDefaultAddress = async (lat, lng, address, houseNum) => {
    const token = sessionStorage.getItem('accessToken') || localStorage.getItem('accessToken');
    if (!token) return; // Guest browsing — nothing to persist to a profile yet.
    try {
      const { userAuthService } = await (async () => require('../../../../services/authService'))();
      const current = addressHelper.getCached();
      const EPS = 0.0005; // ~50m — same pin re-confirmed shouldn't create a duplicate entry
      const existingIdx = current.findIndex(
        (a) => Math.abs(Number(a.lat) - lat) < EPS && Math.abs(Number(a.lng) - lng) < EPS
      );
      const updatedAddresses = existingIdx >= 0
        ? current.map((a, i) => ({ ...a, isDefault: i === existingIdx }))
        : [
            ...current.map((a) => ({ ...a, isDefault: false })),
            { type: 'other', addressLine1: address, addressLine2: houseNum || '', lat, lng, isDefault: true }
          ];
      const res = await userAuthService.updateProfile({ addresses: updatedAddresses });
      if (res?.success && res.user?.addresses) {
        addressHelper.set(res.user.addresses);
      }
    } catch (err) {
      console.error('Failed to save address to profile:', err);
    }
  };

  const handleCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            const { latitude, longitude } = position.coords;
            const apiKey = env.VITE_GOOGLE_MAPS_API_KEY;
            const lang = localStorage.getItem('appLanguage') || 'en';
            const response = await fetch(
              `https://maps.googleapis.com/maps/api/geocode/json?latlng=${latitude},${longitude}&key=${apiKey}&language=${lang}`
            );
            const data = await response.json();

            if (data.status === 'OK' && data.results.length > 0) {
              const result = data.results[0];
              const locationObj = {
                lat: latitude,
                lng: longitude,
                address: result.formatted_address,
                components: result.address_components
              };
              setSelectedLocation(locationObj);
              setMapAddress(result.formatted_address);
              setSearchQuery(result.formatted_address);
              toast.success('Current location detected!');
            }
          } catch (error) {
            toast.error('Failed to get address details');
          }
        },
        (error) => {
          toast.error('Location permission denied or unavailable');
        }
      );
    }
  };

  return (
    <W.div className="min-h-screen bg-gray-50 flex flex-col" style={{ backgroundColor: 'var(--background)' }}>
      {/* Top Navigation Bar */}
      <W.div className="sticky top-0 z-30 px-4 py-3 border-b flex items-center justify-between shadow-xs" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
        <W.div className="flex items-center gap-3">
          <W.button onClick={() => navigate(-1)} className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors" style={{ color: 'var(--text-primary)' }}>
            <FiArrowLeft className="w-5 h-5" />
          </W.button>
          <W.div>
            <W.h1 className="text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>Select Location</W.h1>
            <W.p className="text-[10px] text-gray-400 font-medium">Choose your delivery area & address</W.p>
          </W.div>
        </W.div>
      </W.div>

      <W.div className="max-w-2xl w-full mx-auto p-4 space-y-5 flex-1 pb-60">
        {/* Search Input Box */}
        <W.div className="bg-white dark:bg-gray-900 p-4 rounded-2xl border shadow-xs space-y-2" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
          <W.label className="block text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: 'var(--text-muted)' }}>
            Search Area or Landmark
          </W.label>
          {nearZone && (
            <W.p className="text-[10px] font-semibold ml-1 -mt-1" style={{ color: 'var(--text-muted)' }}>
              Showing places near {nearZone} first. You can still search anywhere.
            </W.p>
          )}
          {isLoaded ? (
            <Autocomplete
              onLoad={onAutocompleteLoad}
              onPlaceChanged={onPlaceChanged}
              options={{
                componentRestrictions: { country: 'in' },
                fields: ['formatted_address', 'geometry', 'name', 'address_components']
              }}
            >
              <W.div className="relative">
                <FiSearch className="absolute left-3.5 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4 z-10" />
                <W.input
                  type="text"
                  placeholder="Search colony, street name, city..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={(e) => {
                    setTimeout(() => {
                      e.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }, 300);
                  }}
                  className="w-full pl-10 pr-10 py-3 border rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all"
                  style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
                {searchQuery && (
                  <W.button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-200 transition-all"
                  >
                    <FiX className="w-4 h-4" />
                  </W.button>
                )}
              </W.div>
            </Autocomplete>
          ) : (
            <W.div className="py-3 px-4 rounded-xl text-xs text-gray-400 bg-gray-100">Loading Map Search...</W.div>
          )}

          {/* Current GPS Location Button */}
          <W.button
            onClick={handleCurrentLocation}
            className="w-full py-2.5 px-3 rounded-xl border border-teal-200 bg-teal-50/50 hover:bg-teal-100/50 text-teal-700 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer mt-2"
          >
            <FiNavigation className="w-4 h-4 text-teal-600 animate-pulse" />
            <W.span>Use Current Location (GPS)</W.span>
          </W.button>
        </W.div>

        {/* Map Location Picker */}
        <W.div className="bg-white dark:bg-gray-900 p-4 rounded-2xl border shadow-xs space-y-3" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
          <W.div className="flex items-center justify-between">
            <W.label className="text-xs font-extrabold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
              <FiMapPin className="text-teal-600" /> Pinpoint Exact Location
            </W.label>
            <W.span className="text-[10px] font-semibold text-gray-400">Drag or click to adjust</W.span>
          </W.div>
          <W.div className="rounded-xl overflow-hidden border" style={{ borderColor: 'var(--border)' }}>
            <LocationPicker
              onLocationSelect={handleLocationSelect}
              initialPosition={selectedLocation}
            />
          </W.div>
          {mapAddress && (
            <W.p className="text-xs font-medium text-gray-600 bg-gray-50 p-2.5 rounded-xl border border-gray-100">
              📍 <W.span className="font-bold text-gray-800">{mapAddress}</W.span>
            </W.p>
          )}
        </W.div>

        {/* Saved Addresses Section */}
        {savedAddresses.length > 0 && (
          <W.div className="bg-white dark:bg-gray-900 p-4 rounded-2xl border shadow-xs space-y-3" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
            <W.label className="block text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: 'var(--text-muted)' }}>
              Choose from Saved Addresses
            </W.label>
            <W.div className="space-y-2.5">
              {savedAddresses.map((addr) => (
                <W.div
                  key={addr._id || addr.id}
                  onClick={async () => {
                    try {
                      await addressHelper.applyAddress(addr);
                      if (!addr.isDefault) {
                        await saveAsDefaultAddress(addr.lat, addr.lng, addr.addressLine1, addr.addressLine2);
                      }
                      toast.success('Location updated!');
                      navigate('/user/home');
                    } catch (err) {
                      toast.error('Failed to apply address');
                    }
                  }}
                  className="flex items-start gap-3 p-3 rounded-xl border hover:border-teal-500/50 hover:bg-teal-50/5 active:scale-[0.99] transition-all cursor-pointer text-left"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--background)' }}
                >
                  <W.div className="w-8 h-8 rounded-full bg-teal-50 flex items-center justify-center shrink-0 mt-0.5">
                    {addr.type === 'work' ? (
                      <FiBriefcase className="w-4 h-4 text-teal-600" />
                    ) : addr.type === 'other' ? (
                      <FiBookmark className="w-4 h-4 text-teal-600" />
                    ) : (
                      <FiHome className="w-4 h-4 text-teal-600" />
                    )}
                  </W.div>
                  <W.div className="flex-1 min-w-0">
                    <W.div className="flex items-center gap-2 mb-0.5">
                      <W.span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded text-teal-700 bg-teal-50">
                        {addr.type || 'Home'}
                      </W.span>
                      {addr.isDefault && (
                        <W.span className="text-[9px] font-bold uppercase text-green-700 bg-green-50 px-1 py-0.5 rounded">
                          Default
                        </W.span>
                      )}
                    </W.div>
                    <W.p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {addr.addressLine2 ? `${addr.addressLine2}, ` : ''}{addr.addressLine1}
                    </W.p>
                    <W.p className="text-[10px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      {addr.city}, {addr.state} - {addr.pincode}
                    </W.p>
                  </W.div>
                </W.div>
              ))}
            </W.div>
          </W.div>
        )}

        {/* House / Flat Number Field */}
        <W.div className="bg-white dark:bg-gray-900 p-4 rounded-2xl border shadow-xs space-y-2" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' }}>
          <W.label className="block text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: 'var(--text-muted)' }}>
            House / Flat / Building No. (Optional)
          </W.label>
          <W.input
            type="text"
            placeholder="e.g. Flat 101, Infinity Tower"
            value={houseNumber}
            onChange={(e) => setHouseNumber(e.target.value)}
            onFocus={(e) => {
              setTimeout(() => {
                e.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 300);
            }}
            className="w-full px-4 py-3 border rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all"
            style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          />
        </W.div>

        {/* Apply Location Button */}
        <W.button
          onClick={() => handleSaveAndApply()}
          disabled={!mapAddress}
          className="w-full py-3.5 rounded-xl font-black text-white text-xs uppercase tracking-wider transition-all active:scale-95 disabled:opacity-50 shadow-lg cursor-pointer"
          style={{ backgroundColor: themeColors.button }}
        >
          Confirm & Save Location
        </W.button>
      </W.div>
    </W.div>
  );
};

export default SelectLocationPage;
