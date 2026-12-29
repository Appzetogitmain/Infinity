/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { localStorage, window, CustomEvent } from '../../web/dom';
import React, { createContext, useState, useContext, useEffect } from 'react';
import api from '../services/api';
import { apiCache } from '../utils/apiCache';

const CityContext = createContext();

export const useCity = () => useContext(CityContext);

// True once the customer has a location of their own (picked, saved or from GPS).
const hasOwnLocation = () => {
  const address = localStorage.getItem('currentAddress');
  if (address && address !== 'Select Location') return true;
  return !!(localStorage.getItem('user_lat') && localStorage.getItem('user_lng'));
};

export const CityProvider = ({ children }) => {
  const [currentCity, setCurrentCity] = useState(null);
  const [cities, setCities] = useState([]);
  const [loading, setLoading] = useState(true);

  const syncCityZone = async (city, { keepOwnLocation = false } = {}) => {
    if (!city || !city.name) return;
    try {
      const { zoneService, publicCatalogService } = await (async () => require('../services/catalogService'))();
      const res = await zoneService.resolveByCity(city.name);
      // Checked after the request: GPS may have filled the location in while it was running.
      if (keepOwnLocation && hasOwnLocation()) return;
      if (res.success && res.zone?.id) {
        localStorage.setItem('user_zone_id', res.zone.id);
        localStorage.setItem('user_zone_name', res.zone.name);
        localStorage.setItem('currentCity', city.name);
        if (res.zone.coordinates?.lat && res.zone.coordinates?.lng) {
          localStorage.setItem('user_lat', String(res.zone.coordinates.lat));
          localStorage.setItem('user_lng', String(res.zone.coordinates.lng));
        }
        if (publicCatalogService?.invalidateCache) {
          publicCatalogService.invalidateCache();
        }
        window.dispatchEvent(new CustomEvent('zoneChanged', { detail: res.zone }));
      }
    } catch (err) {
      console.warn('[CityContext] Failed to sync zone for city:', city.name, err);
    }
  };

  // Load cities and restore selection on mount
  useEffect(() => {
    const initCity = async () => {
      try {
        setLoading(true);

        const CITY_CACHE_KEY = 'public:cities';
        let fetchedCities = apiCache.get(CITY_CACHE_KEY);

        if (!fetchedCities) {
          // Fetch active cities from public API
          const response = await api.get('/public/cities');
          if (response.data.success && response.data.cities.length > 0) {
            fetchedCities = response.data.cities;
            apiCache.set(CITY_CACHE_KEY, fetchedCities, 300); // Cache 5 minutes
          }
        }

        if (fetchedCities && fetchedCities.length > 0) {
          setCities(fetchedCities);

          // Check if user has a saved city
          const savedCityId = localStorage.getItem('selectedCityId');
          let selected = null;

          if (savedCityId) {
            selected = fetchedCities.find(c => c._id === savedCityId || c.id === savedCityId);
          }

          // If no active saved city, fallback to default or first active
          if (!selected) {
            selected = fetchedCities.find(c => c.isDefault) || fetchedCities[0];
          }

          setCurrentCity(selected);
          if (selected) {
            localStorage.setItem('selectedCityId', selected._id || selected.id);
            const currentZoneName = localStorage.getItem('user_zone_name');
            const currentZoneId = localStorage.getItem('user_zone_id');
            if (!currentZoneId || !currentZoneName || currentZoneName.toLowerCase() !== selected.name.toLowerCase()) {
              // A default city must never replace the customer's own location.
              syncCityZone(selected, { keepOwnLocation: true });
            }
          }
        }
      } catch (error) {
        console.error('Failed to load cities:', error);
      } finally {
        setLoading(false);
      }
    };

    initCity();
  }, []);

  const selectCity = (city, options) => {
    setCurrentCity(city);
    if (city) {
      localStorage.setItem('selectedCityId', city._id || city.id);
      syncCityZone(city, options);
    } else {
      localStorage.removeItem('selectedCityId');
    }
  };

  const value = {
    currentCity,
    cities,
    selectCity,
    loading
  };

  return (
    <CityContext.Provider value={value}>
      {children}
    </CityContext.Provider>
  );
};
