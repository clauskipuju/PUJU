import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  doc,
  getDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "../../firebase";

export default function EditHouse() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [price, setPrice] = useState("");
  const [rooms, setRooms] = useState("");

  useEffect(() => {
    const fetchHouse = async () => {
      const docRef = doc(db, "houses", id);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();

        setTitle(data.title);
        setLocation(data.location);
        setPrice(data.price);
        setRooms(data.rooms);
      }
    };

    fetchHouse();
  }, [id]);

  const updateHouse = async (e) => {
    e.preventDefault();

    try {
      await updateDoc(doc(db, "houses", id), {
        title,
        location,
        price: Number(price),
        rooms: Number(rooms),
      });

      alert("✅ Nyumba imehaririwa vizuri!");

      navigate("/owner");
    } catch (error) {
      console.log(error);
      alert(error.message);
    }
  };

  return (
    <div style={{ padding: "30px", maxWidth: "500px", margin: "auto" }}>
      <h2>✏️ Hariri Nyumba</h2>

      <form onSubmit={updateHouse}>
        <input
          type="text"
          placeholder="Jina la nyumba"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        <br /><br />

        <input
          type="text"
          placeholder="Location"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        />

        <br /><br />

        <input
          type="number"
          placeholder="Bei"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />

        <br /><br />

        <input
          type="number"
          placeholder="Idadi ya vyumba"
          value={rooms}
          onChange={(e) => setRooms(e.target.value)}
        />

        <br /><br />

        <button type="submit">
          💾 Save Changes
        </button>
      </form>
    </div>
  );
}