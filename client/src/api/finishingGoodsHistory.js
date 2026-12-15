import { API } from "./userAPI";

export const getFinishingGoodsHistory = (deleted = false) =>
  API.get(deleted ? "/finished-goods/history/deleted" : "/getFinishingGoodsHistory");

export const deleteMovement = (id, revision) =>
  API.delete(`/finished-goods/history/${id}`, { data: { revision } });

export const restoreMovement = (id) => API.post(`/finished-goods/history/${id}/restore`);
