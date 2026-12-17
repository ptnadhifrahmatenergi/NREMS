import {auth,db,DB_ROOT} from "./firebase.js";
import {onAuthStateChanged,signInWithEmailAndPassword,signOut,updatePassword,EmailAuthProvider,reauthenticateWithCredential} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {ref,get,update} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {$,toast,esc} from "./utils.js";
import {seedCompanySettings,addAudit,nextNumber} from "./db.js";
import {setSession,navigate,renderNavigation,getSession} from "./ui.js";

let currentSession=null;
$("#loginForm").onsubmit=async e=>{
  e.preventDefault();$("#loginError").textContent="";
  try{await signInWithEmailAndPassword(auth,$("#loginEmail").value.trim(),$("#loginPassword").value)}
  catch(err){$("#loginError").textContent="Login gagal: "+err.message}
};
$("#logoutBtn").onclick=()=>signOut(auth);
$("#profileBtn").onclick=openProfile;

onAuthStateChanged(auth,async user=>{
  currentSession=null;
  if(!user){$("#loginView").classList.remove("hidden");$("#appView").classList.add("hidden");return}
  try{
    const snap=await get(ref(db,`${DB_ROOT}/users/${user.uid}`));
    const profile=snap.exists()?snap.val():null;
    if(!profile?.role||profile.active===false){await signOut(auth);$("#loginError").textContent="Profil belum terdaftar atau akun dinonaktifkan. Hubungi Admin.";return}
    if(profile.role==="admin") await seedCompanySettings();
    currentSession={uid:user.uid,email:user.email,profile};
    setSession(currentSession);
    $("#loginView").classList.add("hidden");$("#appView").classList.remove("hidden");
    $("#sideUser").textContent=profile.nama||user.email;
    $("#sideRole").textContent=profile.role;
    $("#topUser").textContent=profile.nama||user.email;
    const settings=(await get(ref(db,`${DB_ROOT}/company_settings`))).val()||{};
    $("#sideCompany").textContent=settings.nama||"NRE";
    $("#loginCompany").textContent=settings.nama||"NRE MANAGEMENT SYSTEM";
    const go=k=>navigate(k,go);
    await navigate("dashboard",go);
  }catch(err){toast("Gagal memuat aplikasi: "+err.message)}
});

async function openProfile(){
  if(!currentSession)return;
  const p=currentSession.profile;
  $("#modalRoot").innerHTML=`<div class="modal-backdrop"><form id="profileForm" class="modal"><h2>Profil Saya</h2><div class="form-grid"><label>Nama<input name="nama" required value="${esc(p.nama||"")}"></label><label>Email<input value="${esc(currentSession.email)}" disabled></label><label class="wide">Password baru (opsional)<input name="password" type="password" minlength="8"></label></div><div class="modal-actions"><button type="button" id="closeProfile" class="btn secondary">Batal</button><button class="btn primary">Simpan</button></div></form></div>`;
  $("#closeProfile").onclick=()=>$("#modalRoot").innerHTML="";
  $("#profileForm").onsubmit=async e=>{
    e.preventDefault();const f=Object.fromEntries(new FormData(e.target));try{
      if(f.password){const old=prompt("Masukkan password saat ini");if(!old)return;const cred=EmailAuthProvider.credential(currentSession.email,old);await reauthenticateWithCredential(auth.currentUser,cred);await updatePassword(auth.currentUser,f.password)}
      await update(ref(db,`${DB_ROOT}/users/${currentSession.uid}`),{nama:f.nama});
      currentSession.profile.nama=f.nama;$("#sideUser").textContent=f.nama;$("#topUser").textContent=f.nama;$("#modalRoot").innerHTML="";toast("Profil diperbarui");
    }catch(err){toast("Gagal: "+err.message)}
  };
}

window.testSequence = async () => {
  try {
    const nomor = await nextNumber("TEST");
    console.log("HASIL NOMOR OTOMATIS:", nomor);
    toast("Nomor otomatis berhasil: " + nomor);
    return nomor;
  } catch (err) {
    console.error("SEQUENCE ERROR:", err);
    toast("Gagal: " + err.message);
    throw err;
  }
};
