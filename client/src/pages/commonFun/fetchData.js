import { getAllUsers } from "../../api/userAPI"
import { getLightWatts } from "../../api/lightAPI";
import { getFinishingGoodsHistory } from "../../api/finishingGoodsHistory";

export const fetchUserData = async (setLoading, setUsers, toast) =>{
    getAllUsers()
      .then((res) => {
        setUsers(res.data);
        setLoading(false);
      })
      .catch((err) => {
        const errorMessage = err?.response?.data?.message || err?.message || "Failed to fetch users";
        toast.error(errorMessage);
        setLoading(false);
        console.error("Error fetching users:", err);
      });
}

export const fetchLightWattsData = async (setLightWatts, toast) => {
  try {
    const wattsRes = await getLightWatts();
    setLightWatts(wattsRes.data);
  } catch (err) {
    toast.error(err.message);
  }
};

export const fetchFinishingGoodsHistoryData = async (setLightWatts, toast, setFinishingGoodsHistory) => {
  const [history] = await Promise.all([
    getFinishingGoodsHistory(),
    fetchLightWattsData(setLightWatts, toast),
  ]);
  setFinishingGoodsHistory(history.data);
};
