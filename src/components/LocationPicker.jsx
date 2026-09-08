import { MapContainer, TileLayer, Marker, useMapEvents } from "react-leaflet";
import { useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

function LocationMarker({ onLocationSelect, initialPosition = null }) {
  const [position, setPosition] = useState(initialPosition);

  useMapEvents({
    click(e) {
      const { lat, lng } = e.latlng;

      setPosition([lat, lng]);

      onLocationSelect({
        latitude: lat,
        longitude: lng,
      });
    },
  });

  return position ? <Marker position={position} /> : null;
}

export default function LocationPicker({
  onLocationSelect,
  latitude,
  longitude,
}) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const hasPin = Number.isFinite(lat) && Number.isFinite(lng);
  const center = hasPin ? [lat, lng] : [-6.369, 34.888];
  const initialPosition = hasPin ? [lat, lng] : null;

  return (
    <MapContainer
      key={hasPin ? `${lat},${lng}` : "tanzania"}
      center={center}
      zoom={hasPin ? 14 : 6}
      style={{
        height: "400px",
        width: "100%",
        borderRadius: "10px",
      }}
    >
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      <LocationMarker
        onLocationSelect={onLocationSelect}
        initialPosition={initialPosition}
      />
    </MapContainer>
  );
}