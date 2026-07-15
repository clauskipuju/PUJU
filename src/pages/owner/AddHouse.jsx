import { useState } from "react";

export default function AddHouse() {
  const [formData, setFormData] = useState({
    title: "",
    type: "",
    region: "",
    district: "",
    ward: "",
    street: "",
    price: "",
    rooms: "",
    bathrooms: "",
    parking: "No",
    phone: "",
    whatsapp: "",
    description: "",
  });

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    alert(
      "Hatua inayofuata ni kuhifadhi taarifa kwenye Firebase."
    );

    console.log(formData);
  };

  return (
    <div style={{ maxWidth: "900px", margin: "auto", padding: "30px" }}>
      <h1>🏠 Chapisha Nyumba</h1>

      <form onSubmit={handleSubmit}>

        <input
          name="title"
          placeholder="Jina la Nyumba"
          onChange={handleChange}
        />
        <br /><br />

        <select
          name="type"
          onChange={handleChange}
        >
          <option value="">Aina ya Nyumba</option>
          <option>Single Room</option>
          <option>Self Contained</option>
          <option>Apartment</option>
          <option>Business Premises</option>
        </select>

        <br /><br />

        <input
          name="region"
          placeholder="Mkoa"
          onChange={handleChange}
        />

        <br /><br />

        <input
          name="district"
          placeholder="Wilaya"
          onChange={handleChange}
        />

        <br /><br />

        <input
          name="ward"
          placeholder="Kata"
          onChange={handleChange}
        />

        <br /><br />

        <input
          name="street"
          placeholder="Mtaa"
          onChange={handleChange}
        />

        <br /><br />

        <input
          type="number"
          name="price"
          placeholder="Bei kwa mwezi"
          onChange={handleChange}
        />

        <br /><br />

        <input
          type="number"
          name="rooms"
          placeholder="Idadi ya Vyumba"
          onChange={handleChange}
        />

        <br /><br />

        <input
          type="number"
          name="bathrooms"
          placeholder="Idadi ya Mabafu"
          onChange={handleChange}
        />

        <br /><br />

        <select
          name="parking"
          onChange={handleChange}
        >
          <option>No Parking</option>
          <option>Parking Available</option>
        </select>

        <br /><br />

        <input
          name="phone"
          placeholder="Namba ya Simu"
          onChange={handleChange}
        />

        <br /><br />

        <input
          name="whatsapp"
          placeholder="WhatsApp Number"
          onChange={handleChange}
        />

        <br /><br />

        <textarea
          name="description"
          placeholder="Maelezo ya Nyumba"
          rows="5"
          onChange={handleChange}
        />

        <br /><br />

        <input
          type="file"
          multiple
          accept="image/*"
        />

        <br /><br />

        <input
          type="file"
          accept="video/*"
        />

        <br /><br />

        <button
          type="submit"
          style={{
            padding: "15px 35px",
            background: "#1976d2",
            color: "white",
            border: "none",
            borderRadius: "8px",
            cursor: "pointer",
            fontSize: "16px",
          }}
        >
          📤 Chapisha Nyumba
        </button>

      </form>
    </div>
  );
}