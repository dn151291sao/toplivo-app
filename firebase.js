
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB-5ILfvDTNILBzfkIAkhKn4v7m8tzWU_A",
  authDomain: "my-business-app-fad6a.firebaseapp.com",
  projectId: "my-business-app-fad6a",
  storageBucket: "my-business-app-fad6a.firebasestorage.app",
  messagingSenderId: "243391269879",
  appId: "1:243391269879:web:77d59ca61dc974e9f6bcf2"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export {
  auth,
  db,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
};
