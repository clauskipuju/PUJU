import { useState } from "react";
import Navbar from "../components/Navbar";
import locations from "../data/locations";
import houses from "../data/houses";
import "../styles/Home.css";

function Home() {
  const [selectedRegion, setSelectedRegion] = useState("");
  const [selectedDistrict, setSelectedDistrict] = useState("");
  const [selectedType, setSelectedType] = useState("");
  const [budget, setBudget] = useState("");

  const districts = selectedRegion ? locations[selectedRegion] : [];

  const filteredHouses = houses.filter((house) => {
    return (
      (selectedRegion === "" || house.region === selectedRegion) &&
      (selectedDistrict === "" || house.district === selectedDistrict) &&
      (selectedType === "" || house.type === selectedType) &&
      (budget === "" || house.price <= Number(budget))
    );
  });

  return (
    <div>
      <Navbar />

      <div className="hero">
        <h1>🏠 PUJU - Find Your Home</h1>

        <p>
          Tafuta nyumba, vyumba, apartments na fremu za biashara popote Tanzania.
        </p>

        <div className="search-box">

          <select
            value={selectedRegion}
            onChange={(e) => {
              setSelectedRegion(e.target.value);
              setSelectedDistrict("");
            }}
          >
            <option value="">Chagua Mkoa</option>

            {Object.keys(locations).map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </select>

          <select
            value={selectedDistrict}
            onChange={(e) => setSelectedDistrict(e.target.value)}
          >
            <option value="">Chagua Wilaya</option>

            {districts.map((district) => (
              <option key={district} value={district}>
                {district}
              </option>
            ))}
          </select>

          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
          >
            <option value="">Aina ya Nyumba</option>
            <option value="Single Room">Single Room</option>
            <option value="Self Contained">Self Contained</option>
            <option value="Apartment">Apartment</option>
            <option value="Business Premises">Business Premises</option>
          </select>

          <input
            type="number"
            placeholder="Bajeti"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />

          <button>🔍 Tafuta</button>

        </div>
      </div>

      <div style={{ padding: "40px" }}>
        <h2 style={{ textAlign: "center" }}>Nyumba Zilizopatikana</h2>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "20px",
            justifyContent: "center",
            marginTop: "30px",
          }}
        >
          {filteredHouses.map((house) => (
            <div
              key={house.id}
              style={{
                width: "260px",
                border: "1px solid #ddd",
                borderRadius: "10px",
                overflow: "hidden",
                background: "#fff",
              }}
            >
              <img
                src={house.image}
                alt={house.title}
                style={{
                  width: "100%",
                  height: "170px",
                  objectFit: "cover",
                }}
              />

              <div style={{ padding: "15px" }}>
                <h3>{house.title}</h3>

                <p>
                  {house.region} - {house.district}
                </p>

                <h3 style={{ color: "#2563eb" }}>
                  TZS {house.price.toLocaleString()}
                </h3>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default Home;