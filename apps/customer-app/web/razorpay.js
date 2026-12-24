/** The payment screen is a native package, so it cannot open in a browser. */
export default { open: () => Promise.reject(new Error('not available')) }
