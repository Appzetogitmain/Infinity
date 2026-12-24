declare module 'react-native-razorpay' {
  type Paid = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
  const RazorpayCheckout: { open: (options: Record<string, unknown>) => Promise<Paid> }
  export default RazorpayCheckout
}
