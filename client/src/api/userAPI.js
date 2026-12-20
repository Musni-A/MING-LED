import axios from 'axios';
import { apiBaseURL } from './apiBase';

const baseURL = apiBaseURL(window.location.hostname, import.meta.env.VITE_API_URL);

export const API = axios.create({ baseURL, withCredentials: true });

export const requestPasswordReset = (email) => API.post('/auth/forgot-password', { email })
export const resetPassword = (token, newPassword) => API.post('/auth/reset-password', { token, newPassword })
export const createUser = (data) => API.post('/register', data);
export const getUser = (data) => API.post('/login', data);
export const getAllUsers = (signal) => API.get('/users', { signal })
export const syncAttendance = (signal) => API.post('/attendance/sync', {}, { signal, timeout: 60000 })
export const attendanceSyncStatus = (signal) => API.get('/attendance/sync', { signal, timeout: 30000 })
export const getAttendance = (date, signal) => API.get('/attendance', { params: { date }, signal })
export const deactivateUser = (id) => API.delete(`/users/${id}`)
export const findUser = (id) => API.get(`/users/${id}`)
export const updateUser = (id, data, upType) => API.patch(`/users/${id}`, {data, upType})
export const loggedOut = () => API.post('/logout')
export const checkUser = (signal) => API.get('/me', { signal })
export const requestEmailOtp = (email, currentPassword) => API.post('/users/me/email-otp', { email, currentPassword })
export const verifyEmailOtp = (otp) => API.post('/users/me/email-otp/verify', { otp })
export const requestPasswordOtp = (currentPassword) => API.post('/users/me/password-otp', { currentPassword })
export const verifyPasswordOtp = (otp) => API.post('/users/me/password-otp/verify', { otp })
export const uploadProfileImage = (file) => {
  const formData = new FormData()
  formData.append('profileImage', file)
  return API.post('/users/me/profile-image', formData)
}
