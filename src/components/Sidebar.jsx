import { Link } from "react-router-dom";

function Sidebar({ role }) {
  return (
    <div style={sidebarStyle}>
      <h2 style={{ color: "#fff", marginBottom: "30px" }}>🏠 PUJU</h2>

      <Link to="/dashboard" style={linkStyle}>
        🏠 Dashboard
      </Link>

      {role === "landlord" ? (
        <>
          <Link to="/add-house" style={linkStyle}>
            ➕ Ongeza Nyumba
          </Link>

          <Link to="/my-houses" style={linkStyle}>
            🏡 Nyumba Zangu
          </Link>

          <Link to="/requests" style={linkStyle}>
            📩 Maombi
          </Link>
        </>
      ) : (
        <>
          <Link to="/favorites" style={linkStyle}>
            ❤️ Nyumba Nilizopenda
          </Link>

          <Link to="/my-requests" style={linkStyle}>
            📝 Request Zangu
          </Link>
        </>
      )}

      <Link to="/profile" style={linkStyle}>
        👤 Profile
      </Link>

      <Link to="/" style={linkStyle}>
        🚪 Logout
      </Link>
    </div>
  );
}

const sidebarStyle = {
  width: "250px",
  minHeight: "100vh",
  background: "#1e293b",
  padding: "30px 20px",
  display: "flex",
  flexDirection: "column",
};

const linkStyle = {
  color: "#fff",
  textDecoration: "none",
  marginBottom: "20px",
  fontSize: "17px",
};

export default Sidebar;