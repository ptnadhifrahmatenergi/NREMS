import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

// Ganti nilai ini dengan konfigurasi proyek Firebase perusahaan.
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyCQKbHNa53uvvAVMOdwjjZZFfD7tanpimU",
  authDomain: "nrems-25af9.firebaseapp.com",
  databaseURL: "https://nrems-25af9-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "nrems-25af9",
  storageBucket: "nrems-25af9.firebasestorage.app",
  messagingSenderId: "152156055327",
  appId: "1:152156055327:web:d9d97e997aebeb68e7b22a",
  measurementId: "G-3RMLM74VKC"
  appId: "1:152156055327:web:d9d97e997aebeb68e7b22a"
};
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
export const DB_ROOT = "NRE_SYSTEM_DB_V2";
