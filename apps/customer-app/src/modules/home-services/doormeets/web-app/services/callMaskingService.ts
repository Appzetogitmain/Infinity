/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import api from './api';

export const callBookingParty = async (bookingId) => {
  const response = await api.post(`/call-masking/bookings/${bookingId}/call`);
  return response.data;
};
