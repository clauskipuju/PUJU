import { Routes, Route } from "react-router-dom";

import Home from "./pages/Home";
import Login from "./pages/Login";
import Register from "./pages/Register";

import TenantDashboard from "./pages/TenantDashboard";
import OwnerDashboard from "./pages/OwnerDashboard";
import AgentDashboard from "./pages/AgentDashboard";

import EditHouse from "./pages/owner/EditHouse";

function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />

      <Route path="/login" element={<Login />} />

      <Route path="/register" element={<Register />} />

      <Route
        path="/tenant"
        element={<TenantDashboard />}
      />

      <Route
        path="/owner"
        element={<OwnerDashboard />}
      />

      <Route
        path="/agent"
        element={<AgentDashboard />}
      />

      <Route
        path="/edit-house/:id"
        element={<EditHouse />}
      />
    </Routes>
  );
}

export default App;