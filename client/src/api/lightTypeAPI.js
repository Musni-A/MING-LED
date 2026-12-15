import { API } from "./userAPI";

export const createLightType = (data)=> API.post('/lightType', data);
export const getLightType = (signal) => API.get('/lightType', { signal })
export const deleteLightType = (data)=>API.delete(`/lightType/${data}`)
