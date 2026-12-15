import { getAllUsers } from "../../api/userAPI"
import { getLightWatts } from "../../api/lightAPI";
import { getFinishingGoodsHistory } from "../../api/finishingGoodsHistory";

export const fetchUserData = async (setLoading, setUsers, toast) => {
  try {
    const res = await getAllUsers();
    setUsers(res.data);
  } catch (err) {
    const errorMessage = err?.response?.data?.message || err?.message || "Failed to fetch users";
    toast.error(errorMessage);
    console.error("Error fetching users:", err);
    throw err;
  } finally {
    setLoading(false);
  }
};

export const fetchLightWattsData = async (setLightWatts, toast) => {
  try {
    const wattsRes = await getLightWatts();
    setLightWatts(wattsRes.data);
  } catch (err) {
    toast.error(err.message);
  }
};

export const fetchFinishingGoodsHistoryData = async (setLightWatts, toast, setFinishingGoodsHistory, deleted = false) => {
  const [history] = await Promise.all([
    getFinishingGoodsHistory(deleted),
    fetchLightWattsData(setLightWatts, toast),
  ]);
  setFinishingGoodsHistory(history.data);
};
