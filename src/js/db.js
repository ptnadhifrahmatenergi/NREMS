import { db, DB_ROOT } from "./firebase.js";

import {
  ref,
  get,
  set,
  update,
  remove,
  push,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

import { getErpRelations } from "./schema.js";

/* =====================================================
   DATABASE PATH
===================================================== */

const path = p =>
  `${DB_ROOT}/${p}`.replace(/\/+$/, "");

/* =====================================================
   FUNGSI DATABASE LAMA
   Jangan mengubah kontrak fungsi ini.
===================================================== */

export async function read(node) {
  const s = await get(ref(db, path(node)));
  return s.exists() ? s.val() : {};
}

export async function write(node, data) {
  await set(ref(db, path(node)), data);
}

export async function patch(node, data) {
  await update(ref(db, path(node)), data);
}

export async function erase(node) {
  await remove(ref(db, path(node)));
}

export async function create(node, data) {
  const r = push(ref(db, path(node)));
  await set(r, data);
  return r.key;
}

export async function transact(node, updater) {
  return runTransaction(
    ref(db, path(node)),
    updater
  );
}

/* =====================================================
   AUDIT LOG
===================================================== */

export async function addAudit(
  user,
  action,
  module,
  description
) {
  if (!user?.uid) {
    throw new Error("User tidak valid untuk audit log.");
  }

  return create("audit_logs", {
    actorId: user.uid,
    actorName:
      user.profile?.nama ||
      user.email ||
      "Unknown",
    actorRole: user.profile?.role || "",
    action,
    module,
    description,
    createdAt: Date.now()
  });
}

/* =====================================================
   COMPANY SETTINGS
===================================================== */

export async function seedCompanySettings() {
  const existing = await read("company_settings");

  if (Object.keys(existing).length) return;

  await write("company_settings", {
    nama: "PT. NUSANTARA RAYA ENERGI",
    tagline: "Transportir BBM & Keagenan Energi",
    alamat: "Palembang, Sumatera Selatan",
    kota: "Palembang",
    pimpinan: "Direktur"
  });
}

/* =====================================================
   VALIDASI DASAR
===================================================== */

export function validateRequired(data, fields = []) {
  const errors = [];

  for (const field of fields) {
    const value = data?.[field];

    if (
      value === undefined ||
      value === null ||
      String(value).trim() === ""
    ) {
      errors.push(`${field} wajib diisi.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export function validatePositiveNumber(value, label) {
  const n = Number(value);

  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(
      `${label} harus berupa angka lebih dari nol.`
    );
  }

  return n;
}

/* =====================================================
   RESOLUSI RELASI DATA

   Contoh:
   customerId -> customers/{id}
   productId  -> products/{id}

   Field teks lama tetap dipertahankan sebagai snapshot.
===================================================== */

export async function resolveRelations(
  moduleKey,
  data
) {
  const relations = getErpRelations(moduleKey);
  const result = { ...data };

  const entries = Object.entries(relations);

  for (const [idField, relation] of entries) {
    const id = data?.[idField];

    if (!id) continue;

    const records = await read(relation.target);
    const related = records[id];

    if (!related) {
      throw new Error(
        `${relation.target}: data referensi ${id} tidak ditemukan.`
      );
    }

    if (relation.legacyField) {
      // delivery_orders memiliki dua kemungkinan
      // sumber armada: armada internal atau vendor.
      if (
        moduleKey === "delivery_orders" &&
        relation.legacyField === "armada"
      ) {
        if (
          idField === "fleetId" &&
          data.fleetId
        ) {
          result.armada =
            related[relation.displayField] || "";
        }

        if (
          idField === "vendorId" &&
          data.vendorId
        ) {
          result.armada =
            related[relation.displayField] || "";
        }
      } else {
        result[relation.legacyField] =
          related[relation.displayField] || "";
      }
    }
  }

  return result;
}

/* =====================================================
   MEMBUAT DATA DENGAN RELASI

   Tidak menggantikan create() lama.
   Gunakan hanya setelah UI dan Firebase Rules siap.
===================================================== */

export async function createRelated(
  moduleKey,
  data,
  user = null
) {
  const resolved = await resolveRelations(
    moduleKey,
    data
  );

  const now = Date.now();

  const record = {
    ...resolved,
    createdAt: now,
    updatedAt: now
  };

  if (user?.uid) {
    record.createdBy = user.uid;
  }

  const id = await create(moduleKey, record);

  if (user?.uid) {
    await addAudit(
      user,
      "CREATE",
      moduleKey,
      `Membuat data ${moduleKey}: ${id}`
    );
  }

  return id;
}

/* =====================================================
   MEMPERBARUI DATA DENGAN RELASI
===================================================== */

export async function updateRelated(
  moduleKey,
  id,
  data,
  user = null
) {
  if (!id) {
    throw new Error("ID data tidak ditemukan.");
  }

  const resolved = await resolveRelations(
    moduleKey,
    data
  );

  const record = {
    ...resolved,
    updatedAt: Date.now()
  };

  if (user?.uid) {
    record.updatedBy = user.uid;
  }

  await patch(`${moduleKey}/${id}`, record);

  if (user?.uid) {
    await addAudit(
      user,
      "UPDATE",
      moduleKey,
      `Memperbarui data ${moduleKey}: ${id}`
    );
  }

  return id;
}

/* =====================================================
   PEMERIKSAAN REFERENSI
===================================================== */

export async function checkReference(
  moduleKey,
  id
) {
  if (!moduleKey || !id) return false;

  const records = await read(moduleKey);

  return Boolean(records[id]);
}

/* =====================================================
   NOMOR TRANSAKSI OTOMATIS

   Catatan:
   Fungsi ini menggunakan node sequences.
   Jangan aktifkan sebelum Firebase Rules untuk
   sequences disiapkan dan diuji.
===================================================== */

export async function nextNumber(
  prefix,
  date = new Date()
) {
  if (!prefix) {
    throw new Error("Prefix nomor transaksi wajib diisi.");
  }

  const safePrefix = String(prefix).replace(
    /[^A-Za-z0-9_-]/g,
    "_"
  );

  const year = date.getFullYear();
  const month = String(
    date.getMonth() + 1
  ).padStart(2, "0");

  const sequenceKey = `${safePrefix}_${year}${month}`;

  const result = await transact(
    `sequences/${sequenceKey}`,
    current => {
      const oldValue =
        Number(current?.value || 0);

      return {
        value: oldValue + 1,
        updatedAt: Date.now()
      };
    }
  );

  if (!result.committed || !result.snapshot.exists()) {
    throw new Error(
      "Gagal membuat nomor transaksi."
    );
  }

  const sequence = Number(
    result.snapshot.val().value
  );

  return `${safePrefix}-${year}${month}-${String(
    sequence
  ).padStart(5, "0")}`;
}

/* =====================================================
   PEMERIKSAAN DUPLIKASI NOMOR
===================================================== */

export async function checkDuplicate(
  moduleKey,
  field,
  value,
  excludeId = null
) {
  const records = await read(moduleKey);

  return Object.entries(records).some(
    ([id, record]) => {
      if (id === excludeId) return false;

      return String(record?.[field] ?? "")
        .trim()
        .toLowerCase() ===
        String(value ?? "")
          .trim()
          .toLowerCase();
    }
  );
}

/* =====================================================
   RINGKASAN STATUS DATABASE
===================================================== */

export async function getDatabaseStatus() {
  const settings = await read("company_settings");

  return {
    connected: true,
    databaseRoot: DB_ROOT,
    companyConfigured:
      Object.keys(settings).length > 0,
    checkedAt: Date.now()
  };
}
