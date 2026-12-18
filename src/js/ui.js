import { $,esc,money,number,dateText,toast,csvDownload,today } from "./utils.js";
import {modules,roleNames} from "./schema.js";
import {read,create,patch,erase,addAudit} from "./db.js";
import {buildProfitLoss,calcTax,recordPayment} from "./finance.js";
let session=null, active="dashboard", cache={};
function isMasterActive(record) {
  return String(record?.status || "Aktif").toLowerCase() === "aktif";
}
export function setSession(s){session=s}
export function getSession(){return session}
export function renderNavigation(onNavigate) {
  const nav = $("#navMenu");
  nav.innerHTML = "";

  if (typeof onNavigate !== "function") {
    console.error("renderNavigation menerima callback tidak valid:", onNavigate);
    return;
  }

  let group = "";

  for (const [key, m] of Object.entries(modules)) {
    if (!m.roles.includes(session.profile.role)) continue;

    if (m.group !== group) {
      group = m.group;
      const h = document.createElement("div");
      h.className = "nav-group";
      h.textContent = group;
      nav.append(h);
    }

    const b = document.createElement("button");
    b.className = "nav-item" + (active === key ? " active" : "");
    b.textContent = m.label;

    b.onclick = () => {
      onNavigate(key);
    };

    nav.append(b);
  }
}
function refreshNavigation() {
  const go = key => navigate(key, go);
  return go;
}

// Menghitung total kapasitas seluruh kompartemen
async function getFleetCapacity(node, fleetId) {
  const records = await read(node);

  return Object.values(records || {})
    .filter(item => item.fleetId === fleetId)
    .reduce((total, item) => {
      return total + Number(item.kapasitas || 0);
    }, 0);
}

// Mengambil kompartemen berdasarkan armada
async function getFleetCompartments(node, fleetId) {
  const records = await read(node);

  return Object.entries(records || {})
    .filter(([id, item]) => item.fleetId === fleetId)
    .map(([id, item]) => ({ id, ...item }));
}
function fleetActionButtons(key, id) {
  if (key === "internal_fleet") {
    return `
      <button class="link-btn"
        data-compartments="${esc(id)}">
        Kelola Kompartemen
      </button>`;
  }

  if (key === "vendors") {
    return `
      <button class="link-btn"
        data-vendor-fleet="${esc(id)}">
        Tambah Armada
      </button>`;
  }

  return "";
}
export async function navigate(key,onNavigate){
  if(!modules[key]?.roles.includes(session.profile.role)){toast("Akses tidak diizinkan");return}
  active=key;renderNavigation(onNavigate);
  if(key==="dashboard")return dashboard();
  if(key==="reports")return reports();
  if(key==="users")return users();
  if(key==="company_settings")return companySettings();
  return crud(key);
}
function heading(title,sub="Kelola data perusahaan"){$("#pageTitle").textContent=title;$("#pageSub").textContent=sub}
function stat(title,value,sub="") {return `<div class="panel stat"><small>${title}</small><strong>${value}</strong><span>${sub}</span></div>`}
async function dashboard(){
  heading("Dashboard","Ringkasan aktivitas perusahaan");
  const nodes=["delivery_orders","invoices","sales","purchases","expenses","internal_fleet","drivers"];
  const vals=await Promise.all(nodes.map(read));cache=Object.fromEntries(nodes.map((n,i)=>[n,vals[i]]));
  const dos=Object.values(cache.delivery_orders),inv=Object.values(cache.invoices),sales=Object.values(cache.sales);
  const liters=dos.reduce((a,x)=>a+Number(x.qty||0),0)+sales.reduce((a,x)=>a+Number(x.qty||0),0);
  const outstanding=inv.reduce((a,x)=>a+Number(x.remaining??(Number(x.total||0)-Number(x.paid||0))),0);
  $("#content").innerHTML=`<div class="cards">${stat("Delivery Order",dos.length,"Total tercatat")}${stat("Volume BBM",number(liters)+" L","DO + penjualan BBM")}${stat("Invoice",inv.length,"Dokumen penagihan")}${stat("Piutang",money(outstanding),"Sisa tagihan")}</div>
  <div class="panel"><h2>Ringkasan operasional</h2><div class="report-row"><span>Armada internal</span><b>${Object.keys(cache.internal_fleet||{}).length}</b></div><div class="report-row"><span>Driver terdaftar</span><b>${Object.keys(cache.drivers||{}).length}</b></div><div class="report-row"><span>Penjualan BBM</span><b>${money(sales.reduce((a,x)=>a+Number(x.total||0),0))}</b></div></div>
  <div class="notice">Dashboard ini menghitung data yang tercatat di modul. Pastikan data demo telah dibersihkan sebelum penggunaan produksi.</div>`;
}
async function crud(key){
console.log("CRUD DIPANGGIL:",key);
  const m=modules[key];heading(m.label,"Data tersimpan pada Firebase Realtime Database");
  const rows=Object.entries(await read(key)).map(([id,x])=>({id,...x}));
  const canEdit=session.profile.role!=="owner";
  const fields=m.fields||[];
  $("#content").innerHTML=`<div class="panel"><div class="toolbar"><input id="searchRows" class="field" placeholder="Cari data..."><div><button id="exportRows" class="btn secondary">Ekspor CSV</button> ${canEdit?'<button id="addRow" class="btn primary">＋ Tambah Data</button>':''}</div></div>
  <div class="table-wrap"><table class="data-table"><thead><tr>${fields.map(x=>`<th>${esc(x.label)}</th>`).join("")}<th>Pengelolaan</th><th>Aksi</th></tr></thead><tbody id="rowsBody"></tbody></table></div></div>`;
  const draw = q => {
  const filtered = rows.filter(r =>
    JSON.stringify(r).toLowerCase().includes(
      (q || "").toLowerCase()
    )
  );

  $("#rowsBody").innerHTML = filtered.map(r => `
    <tr>
      ${fields.map(f => `
        <td>${esc(
          f.type === "date"
            ? dateText(r[f.key])
            : r[f.key] ?? "-"
        )}</td>
      `).join("")}

      <td class="actions">
        ${canEdit ? fleetActionButtons(key, r.id) : "-"}
      </td>

      <td class="actions">
        ${canEdit
          ? `<button class="link-btn" data-edit="${esc(r.id)}">Edit</button>
             <button class="link-btn del" data-del="${esc(r.id)}">Hapus</button>`
          : '<span class="badge">Read-only</span>'}
      </td>
    </tr>
  `).join("") || `
    <tr>
      <td colspan="${fields.length + 2}" class="empty">
        Belum ada data
      </td>
    </tr>
  `;

  document.querySelectorAll("#rowsBody [data-edit]").forEach(b => {
    b.onclick = () => {
      formModal(
        key,
        b.dataset.edit,
        rows.find(x => x.id === b.dataset.edit)
      ).catch(err => {
        console.error(err);
        toast("Gagal membuka formulir: " + err.message);
      });
    };
  });

  document.querySelectorAll("#rowsBody [data-del]").forEach(b => {
    b.onclick = () => deleteRow(key, b.dataset.del);
  });

  document.querySelectorAll("[data-compartments]").forEach(b => {
    b.onclick = () => {
      manageCompartments(
        b.dataset.compartments
      );
    };
  });

document.querySelectorAll("[data-vendor-fleet]").forEach(b => {
  b.onclick = () => {
    manageVendorFleet(b.dataset.vendorFleet).catch(err => {
      console.error(err);
      toast("Gagal membuka armada vendor: " + err.message);
    });
  };
});
};
  $("#searchRows").oninput=e=>draw(e.target.value);draw();
  $("#exportRows").onclick=()=>csvDownload(`${key}.csv`,rows.map(({id,...x})=>x));
const addButton = $("#addRow");

if (addButton) {
  addButton.addEventListener("click", function () {
    formModal(key, null, {}).catch(err => {
      console.error(err);
      toast("Gagal membuka formulir: " + err.message);
    });
  });
}

} // Penutup fungsi crud(key)
async function manageCompartments(fleetId) {
  console.log("ID ARMADA:", fleetId);

  const fleetData = await read("internal_fleet");

  console.log("DATA ARMADA FIREBASE:", fleetData);

  const fleet = fleetData?.[fleetId];

  if (!fleet) {
    toast("Armada tidak ditemukan. Periksa Console (F12).");
    return;
  }
  const node = "internal_fleet_compartments";

  async function updateTotalCapacity() {
    const total = await getFleetCapacity(node, fleetId);

    await patch(`internal_fleet/${fleetId}`, {
      kapasitas: total
    });

    return total;
  }

  async function renderManager() {
    const compartments = await getFleetCompartments(node, fleetId);
    const total = await updateTotalCapacity();

    $("#modalRoot").innerHTML = `
      <div class="modal-backdrop">
        <div class="modal">
          <h2>Kompartemen Armada</h2>

          <p><b>Nomor Polisi:</b> ${esc(fleet.unit || "-")}</p>
          <p><b>Total Kapasitas:</b> ${number(total)} Liter</p>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Kompartemen</th>
                  <th>Kapasitas (Liter)</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${compartments.map(item => `
                  <tr>
                    <td>${esc(item.nomorKompartemen || "-")}</td>
                    <td>${number(item.kapasitas || 0)}</td>
                    <td>
                      <button class="link-btn"
                        data-edit-compartment="${esc(item.id)}">
                        Edit
                      </button>
                      <button class="link-btn del"
                        data-delete-compartment="${esc(item.id)}">
                        Hapus
                      </button>
                    </td>
                  </tr>
                `).join("") || `
                  <tr>
                    <td colspan="3" class="empty">
                      Belum ada kompartemen.
                    </td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>

          <div class="modal-actions">
            <button class="btn secondary" id="closeCompartments">
              Tutup
            </button>
            <button class="btn primary" id="addCompartment">
              + Tambah Kompartemen
            </button>
          </div>
        </div>
      </div>
    `;

    $("#closeCompartments").onclick = () => {
      $("#modalRoot").innerHTML = "";
    };

    $("#addCompartment").onclick = () => {
      showEditor(null, {});
    };

    document.querySelectorAll("[data-edit-compartment]").forEach(btn => {
      btn.onclick = () => {
        const item = compartments.find(
          x => x.id === btn.dataset.editCompartment
        );

        if (item) showEditor(item.id, item);
      };
    });

    document.querySelectorAll("[data-delete-compartment]").forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.deleteCompartment;

        if (!confirm("Hapus kompartemen ini?")) return;

        try {
          await erase(`${node}/${id}`);
          await updateTotalCapacity();

          await addAudit(
            session,
            "DELETE",
            "Kompartemen Armada",
            `Menghapus kompartemen armada ${fleet.unit || fleetId}`
          );

          toast("Kompartemen berhasil dihapus");
          await renderManager();
        } catch (err) {
          console.error(err);
          toast("Gagal menghapus: " + err.message);
        }
      };
    });
  }

  function showEditor(id, data) {
    $("#modalRoot").innerHTML = `
      <div class="modal-backdrop">
        <form id="compartmentForm" class="modal">
          <h2>${id ? "Edit" : "Tambah"} Kompartemen</h2>

          <label>
            Nomor Kompartemen
            <input name="nomorKompartemen"
              required
              value="${esc(data.nomorKompartemen || "")}">
          </label>

          <label>
            Kapasitas (Liter)
            <input name="kapasitas"
              type="number"
              min="1"
              required
              value="${esc(data.kapasitas ?? "")}">
          </label>

          <div class="modal-actions">
            <button type="button" class="btn secondary" id="cancelCompartment">
              Batal
            </button>
            <button type="submit" class="btn primary">
              Simpan
            </button>
          </div>
        </form>
      </div>
    `;

    $("#cancelCompartment").onclick = renderManager;

    $("#compartmentForm").onsubmit = async e => {
      e.preventDefault();

      try {
        const raw = Object.fromEntries(new FormData(e.target));

        const nomor = String(raw.nomorKompartemen).trim();
        const kapasitas = Number(raw.kapasitas);

        if (!nomor || !Number.isFinite(kapasitas) || kapasitas <= 0) {
          throw new Error("Nomor dan kapasitas kompartemen harus valid.");
        }

        const duplicate = (await getFleetCompartments(node, fleetId))
          .some(item =>
            item.id !== id &&
            String(item.nomorKompartemen).toLowerCase() === nomor.toLowerCase()
          );

        if (duplicate) {
          throw new Error("Nomor kompartemen sudah digunakan.");
        }

        const record = {
          fleetId,
          nomorKompartemen: nomor,
          kapasitas,
          updatedAt: Date.now()
        };

        if (id) {
          await patch(`${node}/${id}`, record);
        } else {
          await create(node, {
            ...record,
            createdAt: Date.now(),
            createdBy: session.uid
          });
        }

        await updateTotalCapacity();

        await addAudit(
          session,
          id ? "UPDATE" : "CREATE",
          "Kompartemen Armada",
          `${id ? "Mengubah" : "Menambah"} kompartemen ${nomor} pada ${fleet.unit || fleetId}`
        );

        toast("Kompartemen berhasil disimpan");
        await renderManager();

      } catch (err) {
        console.error(err);
        toast("Gagal menyimpan: " + err.message);
      }
    };
  }

  await renderManager();
}
async function manageVendorFleet(vendorId) {
  const vendors = await read("vendors");
  const vendor = vendors[vendorId];

  if (!vendor) {
    toast("Vendor tidak ditemukan.");
    return;
  }

  const node = "vendor_fleet";

  async function renderManager() {
    const records = await read(node);

    const fleets = Object.entries(records || {})
      .filter(([id, item]) => item.vendorId === vendorId)
      .map(([id, item]) => ({ id, ...item }));

    $("#modalRoot").innerHTML = `
      <div class="modal-backdrop">
        <div class="modal">
          <h2>Armada Vendor</h2>
          <p><b>Nama Vendor:</b> ${esc(vendor.nama || "-")}</p>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Nomor Polisi</th>
                  <th>Jenis Kendaraan</th>
                  <th>Total Kapasitas (Liter)</th>
                  <th>Status</th>
                  <th>Pengelolaan</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${await Promise.all(fleets.map(async item => {
                  const capacity = await getFleetCapacity(
                    "vendor_fleet_compartments",
                    item.id
                  );

                  return `
                    <tr>
                      <td>${esc(item.unit || "-")}</td>
                      <td>${esc(item.jenis || "-")}</td>
                      <td>${number(capacity)}</td>
                      <td>${esc(item.status || "Aktif")}</td>
                      <td>
                        <button class="link-btn"
                          data-vendor-compartments="${esc(item.id)}">
                          Kelola Kompartemen
                        </button>
                      </td>
                      <td>
                        <button class="link-btn"
                          data-edit-vendor-fleet="${esc(item.id)}">
                          Edit
                        </button>
                        <button class="link-btn del"
                          data-delete-vendor-fleet="${esc(item.id)}">
                          Hapus
                        </button>
                      </td>
                    </tr>
                  `;
                }))).join("") || `
                  <tr>
                    <td colspan="6" class="empty">
                      Vendor belum memiliki armada.
                    </td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>

          <div class="modal-actions">
            <button type="button" class="btn secondary"
              id="closeVendorFleet">Tutup</button>

            <button type="button" class="btn primary"
              id="addVendorFleet">+ Tambah Armada</button>
          </div>
        </div>
      </div>
    `;

    $("#closeVendorFleet").onclick = () => {
      $("#modalRoot").innerHTML = "";
    };

    $("#addVendorFleet").onclick = () => {
      showFleetEditor(null, {});
    };

    document.querySelectorAll("[data-edit-vendor-fleet]").forEach(btn => {
      btn.onclick = () => {
        const item = fleets.find(
          x => x.id === btn.dataset.editVendorFleet
        );

        if (item) showFleetEditor(item.id, item);
      };
    });

    document.querySelectorAll("[data-delete-vendor-fleet]").forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.deleteVendorFleet;

        try {
          const compartments = await getFleetCompartments(
            "vendor_fleet_compartments",
            id
          );

          if (compartments.length) {
            toast("Hapus kompartemen kendaraan terlebih dahulu.");
            return;
          }

          if (!confirm("Hapus armada vendor ini?")) return;

          await erase(`${node}/${id}`);

          await addAudit(
            session,
            "DELETE",
            "Armada Vendor",
            `Menghapus armada milik ${vendor.nama}`
          );

          toast("Armada vendor berhasil dihapus");
          await renderManager();

        } catch (err) {
          console.error(err);
          toast("Gagal menghapus armada: " + err.message);
        }
      };
    });

    document.querySelectorAll("[data-vendor-compartments]").forEach(btn => {
      btn.onclick = () => {
        manageVendorCompartments(btn.dataset.vendorCompartments)
          .catch(err => {
            console.error(err);
            toast("Gagal membuka kompartemen: " + err.message);
          });
      };
    });
  }

  function showFleetEditor(id, data) {
    $("#modalRoot").innerHTML = `
      <div class="modal-backdrop">
        <form id="vendorFleetForm" class="modal">
          <h2>${id ? "Edit" : "Tambah"} Armada Vendor</h2>

          <label>Nomor Polisi
            <input name="unit" required
              value="${esc(data.unit || "")}">
          </label>

          <label>Jenis Kendaraan
            <input name="jenis" required
              value="${esc(data.jenis || "")}">
          </label>

          <label>Status
            <select name="status">
              <option value="Aktif"
                ${String(data.status || "Aktif").toLowerCase() === "aktif" ? "selected" : ""}>
                Aktif
              </option>
              <option value="Nonaktif"
                ${String(data.status || "").toLowerCase() === "nonaktif" ? "selected" : ""}>
                Nonaktif
              </option>
            </select>
          </label>

          <div class="modal-actions">
            <button type="button" class="btn secondary"
              id="cancelVendorFleet">Batal</button>

            <button type="submit" class="btn primary">Simpan</button>
          </div>
        </form>
      </div>
    `;

    $("#cancelVendorFleet").onclick = renderManager;

    $("#vendorFleetForm").onsubmit = async e => {
      e.preventDefault();

      try {
        const raw = Object.fromEntries(new FormData(e.target));

        const unit = String(raw.unit || "").trim();
        const jenis = String(raw.jenis || "").trim();

        if (!unit || !jenis) {
          throw new Error("Nomor polisi dan jenis kendaraan wajib diisi.");
        }

        const allFleets = await read(node);

        const duplicate = Object.entries(allFleets || {}).some(
          ([rid, item]) =>
            rid !== id &&
            String(item.unit || "").toLowerCase() === unit.toLowerCase()
        );

        if (duplicate) {
          throw new Error("Nomor polisi sudah terdaftar.");
        }

        const record = {
          vendorId,
          unit,
          jenis,
          status: raw.status,
          updatedAt: Date.now()
        };

        if (id) {
          await patch(`${node}/${id}`, record);
        } else {
          await create(node, {
            ...record,
            createdAt: Date.now(),
            createdBy: session.uid
          });
        }

        await addAudit(
          session,
          id ? "UPDATE" : "CREATE",
          "Armada Vendor",
          `${id ? "Mengubah" : "Menambah"} armada ${unit} milik ${vendor.nama}`
        );

        toast("Data armada berhasil disimpan");
        await renderManager();

      } catch (err) {
        console.error(err);
        toast("Gagal menyimpan: " + err.message);
      }
    };
  }

  await renderManager();
}

async function manageVendorCompartments(fleetId) {
  const fleetData = await read("vendor_fleet");
  const fleet = fleetData[fleetId];

  if (!fleet) {
    toast("Armada vendor tidak ditemukan.");
    return;
  }

  const node = "vendor_fleet_compartments";

  async function updateTotalCapacity() {
    const total = await getFleetCapacity(node, fleetId);

    await patch(`vendor_fleet/${fleetId}`, {
      kapasitas: total
    });

    return total;
  }

  async function renderManager() {
    const compartments = await getFleetCompartments(node, fleetId);
    const total = await updateTotalCapacity();

    $("#modalRoot").innerHTML = `
      <div class="modal-backdrop">
        <div class="modal">
          <h2>Kompartemen Armada Vendor</h2>

          <p><b>Nomor Polisi:</b> ${esc(fleet.unit || "-")}</p>
          <p><b>Total Kapasitas:</b> ${number(total)} Liter</p>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Kompartemen</th>
                  <th>Kapasitas (Liter)</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${compartments.map(item => `
                  <tr>
                    <td>${esc(item.nomorKompartemen || "-")}</td>
                    <td>${number(item.kapasitas || 0)}</td>
                    <td>
                      <button class="link-btn"
                        data-edit-vcomp="${esc(item.id)}">Edit</button>
                      <button class="link-btn del"
                        data-delete-vcomp="${esc(item.id)}">Hapus</button>
                    </td>
                  </tr>
                `).join("") || `
                  <tr>
                    <td colspan="3" class="empty">
                      Belum ada kompartemen.
                    </td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>

          <div class="modal-actions">
            <button class="btn secondary" id="closeVComp">Kembali</button>
            <button class="btn primary" id="addVComp">
              + Tambah Kompartemen
            </button>
          </div>
        </div>
      </div>
    `;

    $("#closeVComp").onclick = () => {
  manageVendorFleet(fleet.vendorId).catch(err => {
    console.error(err);
    toast("Gagal kembali ke daftar armada.");
  });
};

    $("#addVComp").onclick = () => showEditor(null, {});

    document.querySelectorAll("[data-edit-vcomp]").forEach(btn => {
      btn.onclick = () => {
        const item = compartments.find(
          x => x.id === btn.dataset.editVcomp
        );

        if (item) showEditor(item.id, item);
      };
    });

    document.querySelectorAll("[data-delete-vcomp]").forEach(btn => {
      btn.onclick = async () => {
        if (!confirm("Hapus kompartemen ini?")) return;

        try {
          await erase(`${node}/${btn.dataset.deleteVcomp}`);
          await updateTotalCapacity();

          await addAudit(
            session,
            "DELETE",
            "Kompartemen Armada Vendor",
            `Menghapus kompartemen armada ${fleet.unit}`
          );

          toast("Kompartemen berhasil dihapus");
          await renderManager();

        } catch (err) {
          console.error(err);
          toast("Gagal menghapus: " + err.message);
        }
      };
    });
  }

  function showEditor(id, data) {
    $("#modalRoot").innerHTML = `
      <div class="modal-backdrop">
        <form id="vendorCompForm" class="modal">
          <h2>${id ? "Edit" : "Tambah"} Kompartemen</h2>

          <label>Nomor Kompartemen
            <input name="nomorKompartemen" required
              value="${esc(data.nomorKompartemen || "")}">
          </label>

          <label>Kapasitas (Liter)
            <input name="kapasitas" type="number"
              min="1" required
              value="${esc(data.kapasitas ?? "")}">
          </label>

          <div class="modal-actions">
            <button type="button" class="btn secondary"
              id="cancelVComp">Batal</button>
            <button type="submit" class="btn primary">Simpan</button>
          </div>
        </form>
      </div>
    `;

    $("#cancelVComp").onclick = () => {
      renderManager();
    };

    $("#vendorCompForm").onsubmit = async e => {
      e.preventDefault();

      try {
        const raw = Object.fromEntries(new FormData(e.target));
        const nomor = String(raw.nomorKompartemen || "").trim();
        const kapasitas = Number(raw.kapasitas);

        if (!nomor || !Number.isFinite(kapasitas) || kapasitas <= 0) {
          throw new Error("Nomor dan kapasitas harus valid.");
        }

        const existing = await getFleetCompartments(node, fleetId);

        const duplicate = existing.some(item =>
          item.id !== id &&
          String(item.nomorKompartemen).toLowerCase() === nomor.toLowerCase()
        );

        if (duplicate) {
          throw new Error("Nomor kompartemen sudah digunakan.");
        }

        const record = {
          fleetId,
          nomorKompartemen: nomor,
          kapasitas,
          updatedAt: Date.now()
        };

        if (id) {
          await patch(`${node}/${id}`, record);
        } else {
          await create(node, {
            ...record,
            createdAt: Date.now(),
            createdBy: session.uid
          });
        }

        await updateTotalCapacity();

        await addAudit(
          session,
          id ? "UPDATE" : "CREATE",
          "Kompartemen Armada Vendor",
          `${id ? "Mengubah" : "Menambah"} kompartemen ${nomor} pada ${fleet.unit}`
        );

        toast("Kompartemen berhasil disimpan");
        await renderManager();

      } catch (err) {
        console.error(err);
        toast("Gagal menyimpan: " + err.message);
      }
    };
  }

  await renderManager();
}
async function deleteRow(key,id) {
  if(!confirm("Hapus data ini? Pastikan tidak ada transaksi terkait."))return;
  await erase(`${key}/${id}`);await addAudit(session,"DELETE",modules[key].label,`Menghapus data ${id}`);toast("Data dihapus");navigate(active,refreshNavigation());
}
async function formModal(key, id, data = {}) {
  const m = modules[key];
  const fields = m.fields || [];

  // Ambil master data hanya untuk Delivery Order
  let master = {
    customers: {},
    products: {},
    internal_fleet: {},
    vendors: {},
    drivers: {},
    customer_destinations:{}
  };

 if (key === "delivery_orders") {
  const nodes = [
    "customers",
    "products",
    "internal_fleet",
    "vendors",
    "drivers",
    "customer_destinations"
  ];

  const values = await Promise.all(nodes.map(read));

  master = Object.fromEntries(
    nodes.map((node, i) => [node, values[i]])
  );
}

if (key === "customer_destinations") {
  master.customers = await read("customers");
}

  const optionList = (records, labelField, selectedId, legacyText = "") => {
  let html = `<option value="">-- Pilih --</option>`;

  if (legacyText && !selectedId) {
    html += `<option value="legacy" selected>${esc(legacyText)} (Data lama)</option>`;
  }

  for (const [recordId, record] of Object.entries(records || {})) {
    if (!isMasterActive(record)) continue;

    html += `
      <option value="${esc(recordId)}"
        ${selectedId === recordId ? "selected" : ""}>
        ${esc(record[labelField] || recordId)}
      </option>`;
  }


    return html;
  };

  const html = fields.map(f => {
  if (key === "delivery_orders" && f.key === "status") {
  const currentStatus = data[f.key] || "Draft";

  return `
    <label>${esc(f.label)}
      <select name="status">
        <option value="Draft"
          ${currentStatus === "Draft" ? "selected" : ""}>
          Draft
        </option>
        <option value="Dalam Perjalanan"
          ${currentStatus === "Dalam Perjalanan" ? "selected" : ""}>
          Dalam Perjalanan
        </option>
        <option value="Selesai"
          ${currentStatus === "Selesai" ? "selected" : ""}>
          Selesai
        </option>
      </select>
    </label>`;
}

if (f.key === "status" || f.key === "aktif") {
  return `
    <label>${esc(f.label)}
      <select name="${f.key}">
        <option value="Aktif"
          ${String(data[f.key] || "Aktif").toLowerCase() === "aktif" ? "selected" : ""}>
          Aktif
        </option>
        <option value="Nonaktif"
          ${String(data[f.key] || "").toLowerCase() === "nonaktif" ? "selected" : ""}>
          Nonaktif
        </option>
      </select>
    </label>`;
}
    if (key === "customer_destinations" && f.key === "customerId") {
  return `
    <label>${esc(f.label)}
      <select name="customerId" required>
        ${optionList(master.customers, "nama", data.customerId)}
      </select>
    </label>`;
}
    if (key === "delivery_orders") {

     if (f.key === "customer") {
  return `
    <label>${esc(f.label)}
      <select name="customerId" id="doCustomer" required>
        ${optionList(master.customers, "nama", data.customerId, data.customer)}
      </select>
    </label>`;
}
if (f.key === "tujuan") {
  return `
    <label>${esc(f.label)}
      <select name="destinationId" id="doDestination" required>
        <option value="">-- Pilih Tujuan --</option>
      </select>
    </label>`;
}
      if (f.key === "produk") {
        return `
          <label>${esc(f.label)}
            <select name="productId">
              ${optionList(master.products, "nama", data.productId, data.produk)}
            </select>
          </label>`;
      }

      if (f.key === "driver") {
        return `
          <label>${esc(f.label)}
            <select name="driverId">
              ${optionList(master.drivers, "nama", data.driverId, data.driver)}
            </select>
          </label>`;
      }

      if (f.key === "armada") {
        let options = `<option value="">-- Pilih Armada --</option>`;

        if (data.armada && !data.fleetId && !data.vendorId) {
          options += `<option value="legacy" selected>${esc(data.armada)} (Data lama)</option>`;
        }

        options += `<optgroup label="Armada Internal">`;

        for (const [rid, r] of Object.entries(master.internal_fleet || {})) {
          if (!isMasterActive(r))continue;
          options += `
            <option value="fleet:${esc(rid)}"
              ${data.fleetId === rid ? "selected" : ""}>
              ${esc(r.unit || rid)}
            </option>`;
        }

        options += `</optgroup><optgroup label="Vendor Angkut">`;

        for (const [rid, r] of Object.entries(master.vendors || {})) {
           if (!isMasterActive(r))continue;
          options += `
            <option value="vendor:${esc(rid)}"
              ${data.vendorId === rid ? "selected" : ""}>
              ${esc(r.nama || rid)}
            </option>`;
        }

        options += `</optgroup>`;

        return `
          <label>${esc(f.label)}
            <select name="armadaChoice">
              ${options}
            </select>
          </label>`;
      }
    }
if (f.key === "tarifAngkut") {
  return `
    <label>Tarif Angkut / Liter
      <input name="tarifAngkut" id="doTarif" type="number"
        value="${esc(data.tarifAngkut ?? "")}" readonly>
    </label>`;
}
    return `
      <label>${esc(f.label)}
        <input name="${f.key}"
          type="${f.type}"
          ${f.required ? "required" : ""}
          value="${esc(data[f.key] ?? "")}">
      </label>`;
  }).join("");

  $("#modalRoot").innerHTML = `
    <div class="modal-backdrop">
      <form id="dataForm" class="modal">
        <h2>${id ? "Edit" : "Tambah"} ${esc(m.label)}</h2>
        <div class="form-grid">${html}</div>
        <div class="modal-actions">
          <button type="button" class="btn secondary" id="cancelModal">Batal</button>
          <button class="btn primary">Simpan</button>
        </div>
      </form>
    </div>`;
// Dropdown tujuan mengikuti Customer yang dipilih
if (key === "delivery_orders") {
  const customerSelect = $("#doCustomer");
  const destinationSelect = $("#doDestination");

  const renderDestinations = () => {
    const customerId = customerSelect.value;
    const selectedDestination = data.destinationId || "";

    let options = `<option value="">-- Pilih Tujuan --</option>`;

    // Mempertahankan data tujuan lama saat edit
    if (
      data.tujuan &&
      !data.destinationId &&
      customerId === (data.customerId || "legacy")
    ) {
      options += `<option value="legacy" selected>
        ${esc(data.tujuan)} (Data lama)
      </option>`;
    }

    for (const [rid, destination] of Object.entries(
      master.customer_destinations || {}
    )) {
      if (destination.customerId !== customerId) continue;
       if (!isMasterActive(destination))continue;

      options += `
        <option value="${esc(rid)}"
          ${selectedDestination === rid ? "selected" : ""}>
          ${esc(destination.namaTujuan || rid)}
        </option>`;
    }

    destinationSelect.innerHTML = options;
  };

  customerSelect.addEventListener("change", renderDestinations);
  renderDestinations();
}
  $("#cancelModal").onclick = () => {
    $("#modalRoot").innerHTML = "";
  };

  $("#dataForm").onsubmit = async e => {
    e.preventDefault();

    const raw = Object.fromEntries(new FormData(e.target));

    for (const f of fields) {
      if (f.type === "number" && raw[f.key] !== "") {
        raw[f.key] = Number(raw[f.key]);
      }
    }

    // Konversi pilihan dropdown menjadi ID dan snapshot teks
    if (key === "delivery_orders") {

  const resolveChoice = (
    field,
    target,
    labelField,
    legacyField
  ) => {
    const selected = raw[field];

    if (selected && selected !== "legacy") {
      const record = master[target][selected];

      if (!record) {
        throw new Error("Data master tidak ditemukan: " + target);
      }

      raw[field] = selected;
      raw[legacyField] = record[labelField] || "";

    } else {
      delete raw[field];

      if (selected === "legacy") {
        raw[legacyField] = data[legacyField] || "";
      } else {
        raw[legacyField] = "";
      }
    }
  };

  // Customer, produk, dan driver
  resolveChoice("customerId", "customers", "nama", "customer");
  resolveChoice("productId", "products", "nama", "produk");
  resolveChoice("driverId", "drivers", "nama", "driver");
      const checks = [
  ["customerId", "customers", "Customer"],
  ["productId", "products", "Produk"],
  ["driverId", "drivers", "Driver"]
];

for (const [field, target, label] of checks) {
  const selected = raw[field];

  if (!selected || selected === "legacy") continue;

  const record = master[target][selected];

  if (!record || !isMasterActive(record)) {
    throw new Error(
      label + " tidak aktif atau tidak ditemukan."
    );
  }
}

  // Tujuan harus milik Customer yang dipilih
  const destinationId = raw.destinationId;
  const customerId = raw.customerId;

  if (destinationId && destinationId !== "legacy") {
    const destination = master.customer_destinations[destinationId];

    if (!destination) {
      throw new Error("Tujuan Customer tidak ditemukan.");
    }
    if (!isMasterActive(destination)) {
  throw new Error("Tujuan Customer sudah Nonaktif.");
}

    if (destination.customerId !== customerId) {
      throw new Error("Tujuan tidak sesuai dengan Customer.");
    }

    raw.destinationId = destinationId;
    raw.tujuan = destination.namaTujuan || "";
    raw.alamatTujuan = destination.alamat || "";

  } else if (destinationId === "legacy") {
    delete raw.destinationId;
    raw.tujuan = data.tujuan || "";

  } else {
    throw new Error("Pilih tujuan Customer terlebih dahulu.");
  }

  // Armada internal atau vendor
  const armadaChoice = raw.armadaChoice;
  delete raw.armadaChoice;

  if (armadaChoice?.startsWith("fleet:")) {
    const rid = armadaChoice.slice(6);
    const record = master.internal_fleet[rid];

    if (!record) throw new Error("Armada internal tidak ditemukan.");
if (!isMasterActive(record)) {
  throw new Error("Armada Internal sudah Nonaktif.");
}
    raw.fleetId = rid;
    raw.vendorId = "";
    raw.armada = record.unit || "";

  } else if (armadaChoice?.startsWith("vendor:")) {
    const rid = armadaChoice.slice(7);
    const record = master.vendors[rid];

    if (!record) throw new Error("Vendor tidak ditemukan.");
if (!isMasterActive(record)) {
  throw new Error("Vendor sudah Nonaktif.");
}
    raw.vendorId = rid;
    raw.fleetId = "";
    raw.armada = record.nama || "";

  } else if (armadaChoice !== "legacy") {
    raw.fleetId = "";
    raw.vendorId = "";
    raw.armada = "";
  }
}

    if (key === "invoices") {
      raw.total =
        Number(raw.subtotal || 0) +
        Number(raw.ppn || 0) +
        Number(raw.pajakLain || 0);

      raw.paid = Number(data.paid || 0);
      raw.remaining = raw.total - raw.paid;
    }

    if (["sales", "purchases"].includes(key)) {
      const tax = calcTax({
        qty: raw.qty,
        price: raw.harga,
        ppnRate: Number(raw.ppnRate || 0),
        pbbkbRate: Number(raw.pbbkbRate || 0)
      });

      raw.subtotal = tax.subtotal;
      raw.ppn = tax.ppn;
      raw.pbbkb = tax.pbbkb;
      raw.total = tax.total;
    }

    if (key === "payments") {
      if (id) {
        throw new Error("Pembayaran yang sudah tercatat tidak boleh diedit.");
      }

      await recordPayment(session, {
        ...raw,
        jumlah: Number(raw.jumlah)
      });

      $("#modalRoot").innerHTML = "";
      toast("Pembayaran dicatat dan saldo invoice diperbarui");
      await navigate(key, refreshNavigation());
      return;
    }

    const record = {
      ...raw,
      updatedAt: Date.now(),
      ...(id ? {} : {
        createdAt: Date.now(),
        createdBy: session.uid
      })
    };

    if (id) {
      await patch(`${key}/${id}`, record);
    } else {
      await create(key, record);
    }

    await addAudit(
      session,
      id ? "UPDATE" : "CREATE",
      m.label,
      `${id ? "Mengubah" : "Menambah"} ${m.label}`
    );

    $("#modalRoot").innerHTML = "";
    toast("Data berhasil disimpan");
    await navigate(key, refreshNavigation());
  };
}
async function users(){
  heading("Manajemen User","Kelola profil dan role pengguna");
  const data=await read("users"),rows=Object.entries(data);
  $("#content").innerHTML=`<div class="panel"><div class="notice">Pembuatan akun Authentication dilakukan melalui Firebase Console atau proses Admin SDK tepercaya. Menu ini hanya mengelola profil role pengguna.</div><div class="table-wrap"><table class="data-table"><thead><tr><th>Nama</th><th>Email</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${rows.map(([id,u])=>`<tr><td>${esc(u.nama)}</td><td>${esc(u.email)}</td><td>${esc(roleNames[u.role]||u.role)}</td><td>${u.active===false?"Nonaktif":"Aktif"}</td><td><button class="link-btn" data-user="${id}">Edit profil</button></td></tr>`).join("")}</tbody></table></div></div>`;
  $("#content [data-user]").forEach(b=>b.onclick=()=>userEdit(b.dataset.user,data[b.dataset.user]));
}
function userEdit(uid,u){
  $("#modalRoot").innerHTML=`<div class="modal-backdrop"><form id="userEdit" class="modal"><h2>Edit profil pengguna</h2><div class="form-grid"><label class="wide">Nama<input name="nama" required value="${esc(u.nama||"")}"></label><label>Email<input value="${esc(u.email||"")}" disabled></label><label>Role<select name="role">${["admin","operasional","finance","owner"].map(r=>`<option value="${r}" ${u.role===r?"selected":""}>${roleNames[r]}</option>`).join("")}</select></label><label>Status<select name="active"><option value="true" ${u.active!==false?"selected":""}>Aktif</option><option value="false" ${u.active===false?"selected":""}>Nonaktif</option></select></label></div><div class="modal-actions"><button type="button" id="cancelUser" class="btn secondary">Batal</button><button class="btn primary">Simpan</button></div></form></div>`;
  $("#cancelUser").onclick=()=>$("#modalRoot").innerHTML="";
  $("#userEdit").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));f.active=f.active==="true";await patch(`users/${uid}`,f);await addAudit(session,"UPDATE","Manajemen User",`Mengubah profil ${u.email}`);$("#modalRoot").innerHTML="";toast("Profil diperbarui");users()};
}
async function reports(){
  heading("Laporan & Analitik","Ringkasan berdasarkan data transaksi");
  const keys=["sales","invoices","expenses","vendor_bills","driver_advances","purchases"];
  const vals=await Promise.all(keys.map(read));const data=Object.fromEntries(keys.map((k,i)=>[k,vals[i]]));
  const pl=buildProfitLoss(data);
  $("#content").innerHTML=`<div class="cards">${stat("Pendapatan",money(pl.revenue),"Penjualan BBM + invoice")}${stat("Biaya",money(pl.cost),"Pengeluaran + tagihan vendor + uang jalan")}${stat("Estimasi Laba/Rugi",money(pl.profit),"Sebelum penyesuaian akuntansi")}${stat("Pembelian BBM",money(Object.values(data.purchases).reduce((a,x)=>a+Number(x.total||0),0)),"Nilai pembelian tercatat")}</div>
  <div class="panel"><h2>Laporan laba rugi sederhana</h2><div class="report-row"><span>Penjualan BBM</span><b>${money(pl.sales)}</b></div><div class="report-row"><span>Pendapatan invoice transportir</span><b>${money(pl.transportIncome)}</b></div><div class="report-row"><span>Total pendapatan</span><b>${money(pl.revenue)}</b></div><div class="report-row"><span>Pengeluaran</span><b>${money(pl.expenses)}</b></div><div class="report-row"><span>Tagihan vendor</span><b>${money(pl.vendorBills)}</b></div><div class="report-row"><span>Uang jalan</span><b>${money(pl.driverAdvances)}</b></div><div class="report-row"><b>Estimasi laba/rugi</b><b>${money(pl.profit)}</b></div><p class="muted">Belum merupakan laporan keuangan final PSAK. Perlu rekonsiliasi, pemetaan akun, persediaan, HPP, pajak, akrual, dan jurnal penyesuaian.</p><button id="printReport" class="btn primary">Cetak laporan</button></div>`;
  $("#printReport").onclick=()=>window.print();
}
async function companySettings(){
  heading("Pengaturan Perusahaan","Identitas perusahaan");
  const s=await read("company_settings");
  $("#content").innerHTML=`<form id="companyForm" class="panel form-grid"><label>Nama Perusahaan<input name="nama" value="${esc(s.nama||"")}"></label><label>Tagline<input name="tagline" value="${esc(s.tagline||"")}"></label><label class="wide">Alamat<textarea name="alamat">${esc(s.alamat||"")}</textarea></label><label>Telepon<input name="telepon" value="${esc(s.telepon||"")}"></label><label>Email<input name="email" value="${esc(s.email||"")}"></label><label>NPWP<input name="npwp" value="${esc(s.npwp||"")}"></label><label>Kota tanda tangan<input name="kota" value="${esc(s.kota||"") }"></label><label>Pimpinan<input name="pimpinan" value="${esc(s.pimpinan||"")}"></label><div class="wide"><button class="btn primary">Simpan pengaturan</button></div></form>`;
  $("#companyForm").onsubmit=async e=>{e.preventDefault();const obj=Object.fromEntries(new FormData(e.target));await patch("company_settings",obj);await addAudit(session,"UPDATE","Pengaturan Perusahaan","Memperbarui identitas perusahaan");toast("Pengaturan disimpan")};
}
console.log("NRE UI VERSION TEST 2026");
alert("UI.JS TERBARU BERHASIL DIMUAT");
