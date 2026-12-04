import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: "agent-nest.firebaseapp.com",
  projectId: "agent-nest",
  storageBucket: "agent-nest.firebasestorage.app",
  messagingSenderId: "103740440621",
  appId: "1:103740440621:web:d3381eb2e1265a168d38a4"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();