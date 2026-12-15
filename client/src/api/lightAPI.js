import { API } from "./userAPI";


export const createLightWatts = (Data)=> API.post('/lightWatts', Data);
export const getLightWatts = (signal) => API.get('/lightWatts', { signal })
export const updateLightWatts = (data) => API.patch('/lightWatts', data)
export const deleteLightWatts = (id) => API.delete(`/lightWatts/${id}`)
export const updateProductStock = (productId, data) => API.patch(`/updateProductStock/${productId}`, data);
export const bulkUpdateProducts = (data) => API.patch('/bulkUpdateProducts', data);
export const productPriceUpdate = (data) => API.patch('/productPriceUpdate', data);
