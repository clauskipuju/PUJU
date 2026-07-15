import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyC5wt3icE1cZ5LBZtAfzgqyLk3Cz2RpddY",
  authDomain: "puju-tz.firebaseapp.com",
  projectId: "puju-tz",
  storageBucket: "puju-tz.firebasestorage.app",
  messagingSenderId: "270322332282",
  appId: "1:270322332282:web:a0b2d5c21739db2ec201c3",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;