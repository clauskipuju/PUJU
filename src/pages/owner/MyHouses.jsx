import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  collection,
  getDocs,
  deleteDoc,
  doc,
} from "firebase/firestore";
import { db } from "../../firebase";

export default function MyHouses() {
  const [houses, setHouses] = useState([]);

  const fetchHouses = async () => {
    const querySnapshot = await getDocs(collection(db, "houses"));

    const data = querySnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    setHouses(data);
  };

  useEffect(() => {
    fetchHouses();
  }, []);

  const deleteHouse = async (id) => {
    const confirmDelete = window.confirm(
      "Una uhakika unataka kufuta nyumba hii?"
    );

    if (!confirmDelete) return;

    await deleteDoc(doc(db, "houses", id));

    alert("✅ Nyumba imefutwa.");

    fetchHouses();
  };

  return (
    <div style={{ padding: "20px" }}>
      <h2>🏘 Nyumba Zangu</h2>

      {houses.length === 0 ? (
        <p>Hakuna nyumba zilizochapishwa.</p>
      ) : (
        houses.map((house) => (
          <div
            key={house.id}
            style={{
              border: "1px solid #ddd",
              borderRadius: "10px",
              overflow: "hidden",
              marginBottom: "20px",
              maxWidth: "500px",
            }}
          >
            {house.image && (
              <img
                src={house.image}
                alt={house.title}
                style={{
                  width: "100%",
                  height: "250px",
                  objectFit: "cover",
                }}
              />
            )}

            <div style={{ padding: "15px" }}>
              <h3>{house.title}</h3>

              <p>📍 {house.location}</p>

              <p>💰 TZS {Number(house.price).toLocaleString()}</p>

              <p>🛏 {house.rooms} vyumba</p>

              <Link to={`/edit-house/${house.id}`}>
                <button
                  style={{
                    marginRight: "10px",
                    padding: "8px 15px",
                    cursor: "pointer",
                    background: "#1976d2",
                    color: "white",
                    border: "none",
                    borderRadius: "5px",
                  }}
                >
                  ✏️ Edit
                </button>
              </Link>

              <button
                onClick={() => deleteHouse(house.id)}
                style={{
                  background: "red",
                  color: "white",
                  padding: "8px 15px",
                  border: "none",
                  borderRadius: "5px",
                  cursor: "pointer",
                }}
              >
                🗑 Delete
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}