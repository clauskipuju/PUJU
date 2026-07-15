import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase";

function Register() {
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [region, setRegion] = useState("");
  const [role, setRole] = useState("Mpangaji");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();

    if (password !== confirmPassword) {
      alert("Password hazifanani.");
      return;
    }

    try {
      const userCredential =
        await createUserWithEmailAndPassword(
          auth,
          email,
          password
        );

      const user = userCredential.user;

      await setDoc(doc(db, "users", user.uid), {
        uid: user.uid,
        fullName,
        phone,
        email,
        region,
        role,
        createdAt: new Date(),
      });

      alert("Usajili umefanikiwa!");

      navigate("/");
    } catch (error) {
      alert(error.message);
    }
  };

  return (
    <div
      style={{
        background: "#f5f7fa",
        minHeight: "100vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <form
        onSubmit={handleRegister}
        style={{
          background: "#fff",
          padding: "40px",
          width: "420px",
          borderRadius: "10px",
          boxShadow: "0 0 10px rgba(0,0,0,0.1)",
        }}
      >
        <h1 style={{ textAlign: "center", color: "#2563eb" }}>
          🏠 PUJU
        </h1>

        <h2 style={{ textAlign: "center" }}>
          Fungua Akaunti
        </h2>

        <p style={{ textAlign: "center", color: "#666" }}></p>
        <input
          type="text"
          placeholder="Jina Kamili"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          style={inputStyle}
          required
        />

        <input
          type="text"
          placeholder="Namba ya Simu"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          style={inputStyle}
          required
        />

        <input
          type="email"
          placeholder="Barua Pepe (Email)"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={inputStyle}
          required
        />

        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          style={inputStyle}
          required
        >
          <option value="">Chagua Mkoa</option>
          <option>Dar es Salaam</option>
          <option>Arusha</option>
          <option>Dodoma</option>
          <option>Mbeya</option>
          <option>Mwanza</option>
          <option>Morogoro</option>
        </select>

        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          style={inputStyle}
        >
          <option>Mpangaji</option>
          <option>Dalali</option>
          <option>Mmiliki wa Nyumba</option>
        </select>

        <input
          type={showPassword ? "text" : "password"}
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={inputStyle}
          required
        />

        <input
          type={showPassword ? "text" : "password"}
          placeholder="Thibitisha Password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          style={inputStyle}
          required
        />

        <label style={{ display: "block", marginTop: "15px" }}>
          <input
            type="checkbox"
            checked={showPassword}
            onChange={() => setShowPassword(!showPassword)}
          />{" "}
          Onyesha Password
        </label>

        <button
          type="submit"
          style={{
            width: "100%",
            marginTop: "20px",
            padding: "12px",
            background: "#2563eb",
            color: "white",
            border: "none",
            borderRadius: "6px",
            fontSize: "16px",
            cursor: "pointer",
          }}
        >
          Jisajili
        </button>

        <p style={{ marginTop: "20px", textAlign: "center" }}>
          Tayari una akaunti?{" "}
          <Link to="/login">Ingia</Link>
        </p>

        <p style={{ textAlign: "center" }}>
          <Link to="/">⬅ Rudi Nyumbani</Link>
        </p>
      </form>
    </div>
  );
}

const inputStyle = {
  width: "100%",
  padding: "12px",
  marginTop: "15px",
  borderRadius: "6px",
  border: "1px solid #ccc",
  boxSizing: "border-box",
};

export default Register;