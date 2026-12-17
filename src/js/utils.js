export const $ = (s, root=document) => root.querySelector(s);
export const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const money = v => "Rp " + Number(v||0).toLocaleString("id-ID");
export const number = v => Number(v||0).toLocaleString("id-ID");
export const dateText = v => v ? new Date(v+"T00:00:00").toLocaleDateString("id-ID") : "-";
export const today = () => new Date().toISOString().slice(0,10);
export function toast(message){const el=$("#toast");el.textContent=message;el.classList.remove("hidden");setTimeout(()=>el.classList.add("hidden"),3000)}
export function id(prefix="NRE"){return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2,7).toUpperCase()}`}
export function csvDownload(filename, rows){
  if(!rows.length){toast("Tidak ada data untuk diekspor");return}
  const cols=[...new Set(rows.flatMap(x=>Object.keys(x)))];
  const csv=[cols.join(";"),...rows.map(r=>cols.map(c=>`"${String(r[c]??"").replaceAll('"','""')}"`).join(";"))].join("\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));a.download=filename;a.click();URL.revokeObjectURL(a.href);
}