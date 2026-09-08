import { Routes, Route, useParams } from "react-router-dom";
import { useAuth } from "./context/AuthContext";

// =====================================================
// NORMAL PROTECTED ROUTE
// =====================================================

import ProtectedRoute from "./components/ProtectedRoute";

// =====================================================
// ROLE PROTECTED ROUTE
// =====================================================

import RoleProtectedRoute from "./components/RoleProtectedRoute";

// =====================================================
// MAIN PAGES
// =====================================================

import Home from "./pages/Home";
import Latest from "./pages/Latest";
import Login from "./pages/Login";
import Register from "./pages/Register";
import VerifyEmail from "./pages/VerifyEmail";

// =====================================================
// TENANT
// =====================================================

import TenantRequests from "./pages/Requests";
import MyRequests from "./pages/MyRequests";
import HouseOffers from "./pages/HouseOffers";
import TenantDashboard from "./pages/TenantDashboard";

// =====================================================
// OWNER / AGENT
// =====================================================

import OwnerRequests from "./pages/owner/Requests";
import OwnerDashboard from "./pages/OwnerDashboard";
import AgentDashboard from "./pages/AgentDashboard";

// =====================================================
// HOUSE
// =====================================================

import HouseDetails from "./pages/HouseDetails";
import EditHouse from "./pages/owner/EditHouse";

// =====================================================
// USER
// =====================================================

import Profile from "./pages/Profile";
import EditProfile from "./pages/EditProfile";
import Settings from "./pages/Settings";
import AboutPuju from "./pages/AboutPuju";

// =====================================================
// COMMUNICATION
// =====================================================

import Messages from "./pages/Messages";
import Chat from "./pages/Chat";

function ChatRoute() {
  const { conversationId } = useParams();
  const { user } = useAuth();
  return <Chat key={`${conversationId || ""}:${user?.uid || "out"}`} />;
}

// =====================================================
// OTHER
// =====================================================

import AdminProtectedRoute from "./components/AdminProtectedRoute";
import AdminLayout from "./pages/admin/AdminLayout";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminUserDetails from "./pages/admin/AdminUserDetails";
import AdminModeration from "./pages/admin/AdminModeration";
import AdminHome from "./pages/admin/AdminHome";
import AdminAppearance from "./pages/admin/AdminAppearance";
import AdminAdvertisements from "./pages/admin/AdminAdvertisements";
import AdminBroadcast from "./pages/admin/AdminBroadcast";
import AdminPayments from "./pages/admin/AdminPayments";
import AccountBlocked from "./pages/AccountBlocked";
import MyFavorites from "./pages/MyFavorites";
import Notifications from "./pages/Notifications";


// =====================================================
// APP
// =====================================================

function App() {
  return (
    <Routes>

      {/* =================================================
          PUBLIC
      ================================================= */}

      <Route
        path="/"
        element={<Home />}
      />

      <Route
        path="/latest"
        element={<Latest />}
      />

      <Route
        path="/login"
        element={<Login />}
      />

      <Route
        path="/register"
        element={<Register />}
      />

      <Route
        path="/verify-email"
        element={<VerifyEmail />}
      />


      {/* =================================================
          TENANT - FIND A HOUSE
          
          ONLY:
          Mpangaji
      ================================================= */}

      <Route
        path="/requests"
        element={
          <RoleProtectedRoute
            allowedRoles={["Mpangaji"]}
          >
            <TenantRequests />
          </RoleProtectedRoute>
        }
      />


      <Route
        path="/requests/new"
        element={
          <RoleProtectedRoute
            allowedRoles={["Mpangaji"]}
          >
            <TenantRequests />
          </RoleProtectedRoute>
        }
      />


      {/* =================================================
          TENANT - MY REQUESTS
      ================================================= */}

      <Route
        path="/my-requests"
        element={
          <RoleProtectedRoute
            allowedRoles={["Mpangaji"]}
          >
            <MyRequests />
          </RoleProtectedRoute>
        }
      />


      {/* =================================================
          TENANT - HOUSE OFFERS
      ================================================= */}

      <Route
        path="/house-offers"
        element={
          <RoleProtectedRoute
            allowedRoles={["Mpangaji"]}
          >
            <HouseOffers />
          </RoleProtectedRoute>
        }
      />


      {/* =================================================
          OWNER / AGENT - TENANT REQUESTS
          
          BOTH:
          Owner
          Agent
      ================================================= */}

      <Route
        path="/owner-requests"
        element={
          <RoleProtectedRoute
            allowedRoles={[
              "Owner",
              "Agent",
            ]}
          >
            <OwnerRequests />
          </RoleProtectedRoute>
        }
      />


      {/* =================================================
          NOTIFICATIONS
          
          ALL LOGGED-IN USERS
      ================================================= */}

      <Route
        path="/notifications"
        element={
          <ProtectedRoute>
            <Notifications />
          </ProtectedRoute>
        }
      />


      {/* =================================================
          FAVORITES
          
          ALL LOGGED-IN USERS
      ================================================= */}

      <Route
        path="/favorites"
        element={
          <ProtectedRoute>
            <MyFavorites />
          </ProtectedRoute>
        }
      />


      {/* =================================================
          MESSAGES
          
          ALL LOGGED-IN USERS
      ================================================= */}

      <Route
        path="/messages"
        element={
          <ProtectedRoute>
            <Messages />
          </ProtectedRoute>
        }
      />


      {/* =================================================
          CHAT
          
          ALL LOGGED-IN USERS
      ================================================= */}

      <Route
        path="/chat/:conversationId"
        element={
          <ProtectedRoute>
            <ChatRoute />
          </ProtectedRoute>
        }
      />


      {/* =================================================
          PROFILE
          
          ALL LOGGED-IN USERS
      ================================================= */}

      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <Profile />
          </ProtectedRoute>
        }
      />


      {/* =================================================
          EDIT PROFILE
          
          ALL LOGGED-IN USERS
      ================================================= */}

      <Route
        path="/edit-profile"
        element={
          <ProtectedRoute>
            <EditProfile />
          </ProtectedRoute>
        }
      />


      {/* =================================================
          SETTINGS
          
          ALL LOGGED-IN USERS
      ================================================= */}

      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <Settings />
          </ProtectedRoute>
        }
      />

      <Route
        path="/about-puju"
        element={
          <ProtectedRoute>
            <AboutPuju />
          </ProtectedRoute>
        }
      />

      <Route
        path="/account-blocked"
        element={<AccountBlocked />}
      />

      <Route
        path="/admin"
        element={
          <AdminProtectedRoute>
            <AdminLayout />
          </AdminProtectedRoute>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="users/:userId" element={<AdminUserDetails />} />
        <Route path="moderation" element={<AdminModeration />} />
        <Route path="home" element={<AdminHome />} />
        <Route path="appearance" element={<AdminAppearance />} />
        <Route path="advertisements" element={<AdminAdvertisements />} />
        <Route path="broadcast" element={<AdminBroadcast />} />
        <Route path="payments" element={<AdminPayments />} />
      </Route>


      {/* =================================================
          HOUSE DETAILS
          
          PUBLIC
      ================================================= */}

      <Route
        path="/house/:id"
        element={<HouseDetails />}
      />


      {/* =================================================
          TENANT DASHBOARD
          
          ONLY:
          Mpangaji
      ================================================= */}

      <Route
        path="/tenant-dashboard"
        element={
          <RoleProtectedRoute
            allowedRoles={["Mpangaji"]}
          >
            <TenantDashboard />
          </RoleProtectedRoute>
        }
      />


      {/* =================================================
          OWNER DASHBOARD
          
          ONLY:
          Owner
      ================================================= */}

      <Route
        path="/owner-dashboard"
        element={
          <RoleProtectedRoute
            allowedRoles={["Owner"]}
          >
            <OwnerDashboard />
          </RoleProtectedRoute>
        }
      />


      {/* =================================================
          AGENT DASHBOARD
          
          ONLY:
          Agent
      ================================================= */}

      <Route
        path="/agent-dashboard"
        element={
          <RoleProtectedRoute
            allowedRoles={["Agent"]}
          >
            <AgentDashboard />
          </RoleProtectedRoute>
        }
      />


      {/* =================================================
          EDIT HOUSE
          
          OWNER + AGENT
      ================================================= */}

      <Route
        path="/edit-house/:id"
        element={
          <RoleProtectedRoute
            allowedRoles={[
              "Owner",
              "Agent",
            ]}
          >
            <EditHouse />
          </RoleProtectedRoute>
        }
      />

    </Routes>
  );
}

export default App;