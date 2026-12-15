import { API } from "./userAPI";

export const getPartsHistory = () => API.get('/parts-history/dates')
export const getPartsHistoryByDate = (date) => API.get(`/parts-history/${date}`)
export const getDeletedPartsMovements = () => API.get("/parts-history/deleted");
export const deletePartsMovement = (id, revision) =>
  API.delete(`/parts-history/${id}`, { data: { revision } });
export const restorePartsMovement = (id) => API.post(`/parts-history/${id}/restore`);
