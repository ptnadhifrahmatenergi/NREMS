import {db,DB_ROOT} from "./firebase.js";
import {ref,get,set,update,remove,push,runTransaction} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
const path=p=>`${DB_ROOT}/${p}`.replace(/\/$/,"");
export async function read(node){const s=await get(ref(db,path(node)));return s.exists()?s.val():{}}
export async function write(node,data){await set(ref(db,path(node)),data)}
export async function patch(node,data){await update(ref(db,path(node)),data)}
export async function erase(node){await remove(ref(db,path(node)))}
export async function create(node,data){const r=push(ref(db,path(node)));await set(r,data);return r.key}
export async function transact(node, updater){return runTransaction(ref(db,path(node)),updater)}
export async function addAudit(user,action,module,description){
  await create("audit_logs",{actorId:user.uid,actorName:user.profile?.nama||user.email,actorRole:user.profile?.role,action,module,description,createdAt:Date.now()});
}
export async function seedCompanySettings(){
  const existing=await read("company_settings");
  if(Object.keys(existing).length)return;
  await write("company_settings",{nama:"PT. NUSANTARA RAYA ENERGI",tagline:"Transportir BBM & Keagenan Energi",alamat:"Palembang, Sumatera Selatan",kota:"Palembang",pimpinan:"Direktur"});
}
