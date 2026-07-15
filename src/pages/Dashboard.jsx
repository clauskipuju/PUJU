import Sidebar from "../components/Sidebar";

function Dashboard() {
  // Badilisha "tenant" kuwa "landlord" ili kuona menu za mwenye nyumba
  const role = "tenant";

  return (
    <div style={{ display: "flex" }}>
      <Sidebar role={role} />

      <div style={{ flex: 1, padding: "30px" }}>
        <h1>Karibu PUJU Dashboard</h1>

        <p>Umeingia kwenye akaunti yako.</p>

        <div
          style={{
            marginTop: "30px",
            display: "grid",
            gridTemplateColumns: "repeat(3,1fr)",
            gap: "20px",
          }}
        >
          <div style={cardStyle}>
            <h3>🏠 Nyumba</h3>
            <h2>25</h2>
          </div>

          <div style={cardStyle}>
            <h3>📩 Requests</h3>
            <h2>8</h2>
          </div>

          <div style={cardStyle}>
            <h3>👥 Watumiaji</h3>
            <h2>120</h2>
          </div>
        </div>
      </div>
    </div>
  );
}

const cardStyle = {
  background: "#fff",
  padding: "20px",
  borderRadius: "10px",
  boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
  textAlign: "center",
};

export default Dashboard;