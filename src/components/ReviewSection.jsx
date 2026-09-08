import { useState, useEffect } from "react";
import { getAuth } from "firebase/auth";
import {
  collection,
  addDoc,
  serverTimestamp,
  query,
  where,
  orderBy,
  getDocs,
} from "firebase/firestore";
import { db } from "../firebase";

function ReviewSection({ houseId }) {
  const auth = getAuth();
  const user = auth.currentUser;

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [reviews, setReviews] = useState([]);

  const handleSubmit = async () => {
    if (!user) {
      alert("Please login first.");
      return;
    }

    if (!comment.trim()) {
      alert("Please write a review.");
      return;
    }

    setLoading(true);

    try {
      await addDoc(collection(db, "reviews"), {
        houseId,
        userId: user.uid,
        userName: user.displayName || "Anonymous",
        rating,
        comment,
        createdAt: serverTimestamp(),
      });

      alert("Review submitted successfully!");

      setComment("");
      setRating(5);
      await fetchReviews();
    } catch (error) {
      console.error(error);
      alert("Failed to submit review.");
    }

    setLoading(false);
  };
  const fetchReviews = async () => {
    try {
      const q = query(
        collection(db, "reviews"),
        where("houseId", "==", houseId),
        orderBy("createdAt", "desc")
      );

      const snapshot = await getDocs(q);

      setReviews(
        snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }))
      );
    } catch (error) {
      console.error(error);
      setReviews([]);
    }
  };

useEffect(() => {
  fetchReviews();
}, [houseId]);
  return (
    <div
      style={{
        marginTop: "40px",
        background: "#fff",
        padding: "20px",
        borderRadius: "10px",
        boxShadow: "0 2px 10px rgba(0,0,0,0.1)",
      }}
    >
      <h2>⭐ Reviews & Ratings</h2>

      <label>Rating</label>

      <select
        value={rating}
        onChange={(e) => setRating(Number(e.target.value))}
        style={{
          width: "100%",
          padding: "10px",
          margin: "10px 0 20px",
        }}
      >
        <option value={5}>⭐⭐⭐⭐⭐ (5)</option>
        <option value={4}>⭐⭐⭐⭐ (4)</option>
        <option value={3}>⭐⭐⭐ (3)</option>
        <option value={2}>⭐⭐ (2)</option>
        <option value={1}>⭐ (1)</option>
      </select>

      <label>Your Review</label>

      <textarea
        rows={4}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Write your review..."
        style={{
          width: "100%",
          padding: "10px",
          marginTop: "10px",
          marginBottom: "20px",
        }}
      />

      <button
        onClick={handleSubmit}
        disabled={loading}
        style={{
          width: "100%",
          padding: "12px",
          background: "#2563eb",
          color: "#fff",
          border: "none",
          borderRadius: "8px",
          cursor: "pointer",
        }}
      >
        {loading ? "Submitting..." : "⭐ Submit Review"}
      </button>
      <hr style={{ margin: "30px 0" }} />

<h3>Reviews</h3>

{reviews.length === 0 ? (
  <p>No reviews yet.</p>
) : (
  reviews.map((review) => (
    <div
      key={review.id}
      style={{
        borderBottom: "1px solid #ddd",
        padding: "15px 0",
      }}
    >
      <strong>{review.userName}</strong>

      <p>{"⭐".repeat(review.rating)}</p>

      <p>{review.comment}</p>
    </div>
  ))
)}
    </div>
  );
  }

export default ReviewSection;