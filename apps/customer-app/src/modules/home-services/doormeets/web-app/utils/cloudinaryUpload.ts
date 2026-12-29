/** Nothing in Infinity asks for a photo here yet. */
export const uploadToCloudinaryFull = (): Promise<{ secure_url: string }> => Promise.reject(new Error('Photos cannot be added yet.'))
export const uploadToCloudinary = async () => (await uploadToCloudinaryFull()).secure_url
export default uploadToCloudinary
