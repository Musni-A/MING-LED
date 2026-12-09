import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './App.css'
import { createBrowserRouter, Routes, Route, RouterProvider } from 'react-router-dom';
import RegisterPage from './pages/componants/registerUserPage.jsx';
import LoginPage from './pages/loginPage.jsx';
import Employee from './pages/employee.jsx';
import Inventory from './pages/inventory.jsx';
import Reports from './pages/reports.jsx';
import Attendance from './pages/attendance.jsx';
import UserProfile from './pages/userProfile.jsx';
import FinishedGoods from './pages/finishedGoods.jsx'
import WideTableComponent from './pages/componants/deliverProduct.jsx';
import NotFoundAnimated from './pages/componants/notFound.jsx';
import ForgotPassword from './pages/componants/forgotPassword.jsx';
import ResetPassword from './pages/componants/resetPassword.jsx';
import Dashboard from './pages/dashboard.jsx';

const router = createBrowserRouter([
  {
    path : '/registerEmpoloyee',
    element : <RegisterPage/>
  },
  {
    path : '/',
    element : <LoginPage/>
  },
  {
    path: '/dashboard',
    element: <Dashboard />
  },
  {
    path : '/finishedGoods',
    element : <FinishedGoods/>
  },
  {
    path : '/employee',
    element : <Employee/>
  },
  {
    path : '/inventory',
    element : <Inventory/>
  },
  {
    path : '/reports',
    element : <Reports/>
  },
  {
    path : '/attendance',
    element : <Attendance/>
  },
  {
    path : '/profile',
    element : <UserProfile/>
  },
  {
    path: "/forgot-password",
    element: <ForgotPassword />
  },
  {
    path: "/reset-password",
    element: <ResetPassword />
  },
  {
    path: '*',  // This catches all undefined routes
    element: <NotFoundAnimated />
  }
])

createRoot(document.getElementById('root')).render(
  // <StrictMode>
    <RouterProvider router={router} />
  // </StrictMode>,
)
