/*
 * NRE MANAGEMENT SYSTEM
 * ERP Schema Version 2.0
 *
 * Prinsip kompatibilitas:
 * 1. Nama modul lama dipertahankan.
 * 2. Nama field lama dipertahankan.
 * 3. Relasi ID disiapkan terpisah agar CRUD lama tidak rusak.
 * 4. Tidak ada migrasi atau penghapusan data otomatis.
 */

const f = (
  key,
  label,
  type = "text",
  required = false
) => ({
  key,
  label,
  type,
  required
});

const moduleDef = (
  label,
  group,
  roles,
  fields = [],
  extra = {}
) => ({
  label,
  group,
  roles,
  fields,
  ...extra
});

export const roleNames = {
  admin: "Admin",
  operasional: "Operasional",
  finance: "Finance",
  owner: "Owner"
};

/* =====================================================
   PENGATURAN SISTEM
===================================================== */

export const ERP_CONFIG = {
  systemName: "NRE Management System",
  version: "2.0",
  databaseRoot: "NRE_SYSTEM_DB_V2",

  businessLines: {
    transportir: {
      label: "Transportir BBM",
      enabled: true
    },
    keagenan: {
      label: "Keagenan BBM",
      enabled: true
    }
  },

  invoice: {
    mode: "automatic",
    triggerTransportir: "delivery_completed",
    triggerKeagenan: "delivery_completed",
    preventDuplicate: true
  },

  inventory: {
    modes: ["direct_drop", "stock"],
    defaultMode: "direct_drop",
    trackStockMovement: true
  },

  tax: {
    mode: "configurable",
    useEffectiveDate: true,
    editableBy: ["admin", "finance"]
  },

  currency: "IDR",
  quantityUnit: "liter"
};

/* =====================================================
   MASTER DATA
===================================================== */

export const modules = {

  dashboard: moduleDef(
    "Dashboard",
    "Utama",
    ["admin", "operasional", "finance", "owner"]
  ),

  internal_fleet: moduleDef(
    "Armada Internal",
    "Operasional",
    ["admin", "operasional", "owner"],
    [
      f("unit", "Nomor Polisi", "text", true),
      f("jenis", "Jenis Armada", "text", true),
      f("kapasitas", "Kapasitas (Liter)", "number"),
      f("kim", "Masa Berlaku KIM", "date"),
      f("keur", "Masa Berlaku KEUR", "date"),
      f("stnk", "Masa Berlaku STNK", "date"),
      f("tera", "Masa Berlaku Tera", "date"),
      f("status", "Status")
    ]
  ),

  vendors: moduleDef(
    "Vendor Angkut",
    "Operasional",
    ["admin", "operasional", "owner"],
    [
      f("nama", "Nama Vendor", "text", true),
      f("kontak", "Kontak"),
      f("unit", "Jumlah Armada", "number"),
      f("status", "Status")
    ]
  ),

  drivers: moduleDef(
    "Driver",
    "Operasional",
    ["admin", "operasional", "owner"],
    [
      f("nama", "Nama Driver", "text", true),
      f("sim", "Masa Berlaku SIM", "date"),
      f("hsse", "Masa Berlaku HSSE", "date"),
      f("idcard", "Masa Berlaku ID Card", "date"),
      f("telepon", "No. HP")
    ]
  ),

  customers: moduleDef(
    "Customer & Tujuan",
    "Komersial",
    ["admin", "finance", "owner"],
    [
      f("nama", "Nama Customer", "text", true),
      f("tujuan", "Tujuan"),
      f("alamat", "Alamat Tujuan"),
      f("tarif", "Tarif Angkut / Liter", "number"),
      f("status", "Status")
    ]
  ),

  suppliers: moduleDef(
    "Supplier BBM",
    "Komersial",
    ["admin", "finance", "owner"],
    [
      f("nama", "Nama Supplier", "text", true),
      f("kontak", "Kontak"),
      f("alamat", "Alamat"),
      f("npwp", "NPWP"),
      f("status", "Status")
    ]
  ),

  products: moduleDef(
    "Produk BBM",
    "Komersial",
    ["admin", "finance", "owner"],
    [
      f("kode", "Kode Produk", "text", true),
      f("nama", "Nama Produk", "text", true),
      f("satuan", "Satuan"),
      f("aktif", "Status")
    ]
  ),

  tariffs: moduleDef(
    "Master Tarif",
    "Komersial",
    ["admin", "finance", "owner"],
    [
      f("nama", "Nama Tarif", "text", true),
      f("customer", "Customer"),
      f("tujuan", "Tujuan"),
      f("produk", "Produk"),
      f("jenis", "Jenis Tarif"),
      f("harga", "Tarif / Liter", "number", true),
      f("berlakuMulai", "Berlaku Mulai", "date"),
      f("berlakuSampai", "Berlaku Sampai", "date"),
      f("status", "Status")
    ]
  ),

  /* ===================================================
     TRANSAKSI OPERASIONAL
  =================================================== */

  delivery_orders: moduleDef(
    "Delivery Order",
    "Transaksi",
    ["admin", "operasional", "finance", "owner"],
    [
      f("nomor", "Nomor DO / SJ", "text", true),
      f("tanggal", "Tanggal", "date", true),
      f("customer", "Customer", "text", true),
      f("tujuan", "Tujuan"),
      f("produk", "Produk BBM"),
      f("qty", "Quantity (Liter)", "number", true),
      f("armada", "Armada / Vendor"),
      f("driver", "Driver"),
      f("status", "Status")
    ],
    {
      businessLine: ["transportir", "keagenan"],
      workflow: true
    }
  ),

  /* ===================================================
     TRANSAKSI PEMBELIAN DAN PENJUALAN
  =================================================== */

  purchases: moduleDef(
    "Pembelian BBM",
    "Transaksi",
    ["admin", "finance", "owner"],
    [
      f("nomor", "Nomor Pembelian", "text", true),
      f("tanggal", "Tanggal", "date", true),
      f("supplier", "Supplier", "text", true),
      f("produk", "Produk"),
      f("qty", "Quantity (Liter)", "number", true),
      f("harga", "Harga / Liter", "number", true),
      f("subtotal", "Subtotal", "number"),
      f("ppnRate", "Tarif PPN (%)", "number"),
      f("pbbkbRate", "Tarif PBBKB (%)", "number"),
      f("ppn", "PPN", "number"),
      f("pbbkb", "PBBKB", "number"),
      f("total", "Total", "number"),
      f("status", "Status")
    ],
    {
      businessLine: ["keagenan"],
      workflow: true
    }
  ),

  sales: moduleDef(
    "Penjualan BBM",
    "Transaksi",
    ["admin", "finance", "owner"],
    [
      f("nomor", "Nomor Penjualan", "text", true),
      f("tanggal", "Tanggal", "date", true),
      f("customer", "Customer", "text", true),
      f("produk", "Produk"),
      f("qty", "Quantity (Liter)", "number", true),
      f("harga", "Harga / Liter", "number", true),
      f("subtotal", "Subtotal", "number"),
      f("ppnRate", "Tarif PPN (%)", "number"),
      f("pbbkbRate", "Tarif PBBKB (%)", "number"),
      f("ppn", "PPN", "number"),
      f("pbbkb", "PBBKB", "number"),
      f("total", "Total", "number"),
      f("status", "Status")
    ],
    {
      businessLine: ["keagenan"],
      workflow: true
    }
  ),

  /* ===================================================
     PERSEDIAAN
  =================================================== */

  warehouses: moduleDef(
    "Lokasi Persediaan",
    "Persediaan",
    ["admin", "operasional", "finance", "owner"],
    [
      f("kode", "Kode Lokasi", "text", true),
      f("nama", "Nama Lokasi", "text", true),
      f("alamat", "Alamat"),
      f("jenis", "Jenis Lokasi"),
      f("status", "Status")
    ]
  ),

  stock_items: moduleDef(
    "Master Persediaan",
    "Persediaan",
    ["admin", "operasional", "finance", "owner"],
    [
      f("kode", "Kode Barang", "text", true),
      f("nama", "Nama Barang", "text", true),
      f("kategori", "Kategori"),
      f("satuan", "Satuan"),
      f("stokMinimum", "Stok Minimum", "number"),
      f("metode", "Metode Persediaan"),
      f("status", "Status")
    ]
  ),

  goods_receipts: moduleDef(
    "Penerimaan Barang",
    "Persediaan",
    ["admin", "operasional", "finance", "owner"],
    [
      f("nomor", "Nomor Penerimaan", "text", true),
      f("tanggal", "Tanggal", "date", true),
      f("supplier", "Supplier"),
      f("produk", "Produk"),
      f("qty", "Quantity", "number", true),
      f("lokasi", "Lokasi"),
      f("referensi", "Referensi Pembelian"),
      f("status", "Status")
    ]
  ),

  stock_movements: moduleDef(
    "Mutasi Persediaan",
    "Persediaan",
    ["admin", "operasional", "finance", "owner"],
    [
      f("nomor", "Nomor Mutasi", "text", true),
      f("tanggal", "Tanggal", "date", true),
      f("barang", "Barang", "text", true),
      f("jenis", "Jenis Mutasi", "text", true),
      f("qty", "Quantity", "number", true),
      f("lokasiAsal", "Lokasi Asal"),
      f("lokasiTujuan", "Lokasi Tujuan"),
      f("referensi", "Referensi Transaksi"),
      f("keterangan", "Keterangan")
    ]
  ),

  /* ===================================================
     KEUANGAN
  =================================================== */

  invoices: moduleDef(
    "Invoice",
    "Keuangan",
    ["admin", "finance", "owner"],
    [
      f("nomor", "Nomor Invoice", "text", true),
      f("tanggal", "Tanggal", "date", true),
      f("customer", "Customer", "text", true),
      f("referensi", "Referensi DO / Penjualan"),
      f("subtotal", "Subtotal", "number"),
      f("ppn", "PPN", "number"),
      f("pajakLain", "Pajak Tambahan (+/-)", "number"),
      f("total", "Total", "number"),
      f("jatuhTempo", "Jatuh Tempo", "date"),
      f("status", "Status Bayar")
    ],
    {
      generatedByWorkflow: true
    }
  ),

  payments: moduleDef(
    "Pembayaran Customer",
    "Keuangan",
    ["admin", "finance", "owner"],
    [
      f("tanggal", "Tanggal", "date", true),
      f("invoiceId", "ID Invoice", "text", true),
      f("metode", "Metode"),
      f("jumlah", "Jumlah", "number", true),
      f("catatan", "Catatan")
    ]
  ),

  vendor_bills: moduleDef(
    "Tagihan Vendor",
    "Keuangan",
    ["admin", "finance", "owner"],
    [
      f("tanggal", "Tanggal", "date", true),
      f("vendor", "Vendor"),
      f("nomor", "No. Tagihan"),
      f("jumlah", "Jumlah", "number"),
      f("status", "Status")
    ]
  ),

  driver_advances: moduleDef(
    "Uang Jalan Driver",
    "Keuangan",
    ["admin", "finance", "owner"],
    [
      f("tanggal", "Tanggal", "date", true),
      f("driver", "Driver"),
      f("nomorDO", "Nomor DO"),
      f("jumlah", "Jumlah", "number"),
      f("status", "Status")
    ]
  ),

  expenses: moduleDef(
    "Pengeluaran",
    "Keuangan",
    ["admin", "finance", "owner"],
    [
      f("tanggal", "Tanggal", "date", true),
      f("kategori", "Kategori"),
      f("deskripsi", "Deskripsi"),
      f("jumlah", "Jumlah", "number", true),
      f("lini", "Lini Bisnis")
    ]
  ),

  tax_configs: moduleDef(
    "Konfigurasi Pajak",
    "Keuangan",
    ["admin", "finance", "owner"],
    [
      f("nama", "Nama Konfigurasi", "text", true),
      f("jenis", "Jenis Pajak", "text", true),
      f("tarif", "Tarif (%)", "number", true),
      f("berlakuMulai", "Berlaku Mulai", "date", true),
      f("berlakuSampai", "Berlaku Sampai", "date"),
      f("status", "Status")
    ]
  ),

  /* ===================================================
     AKUNTANSI
  =================================================== */

  journals: moduleDef(
    "Jurnal Akuntansi",
    "Akuntansi",
    ["admin", "finance", "owner"],
    [
      f("tanggal", "Tanggal", "date", true),
      f("nomor", "Nomor Jurnal"),
      f("akun", "Akun", "text", true),
      f("debit", "Debit", "number"),
      f("kredit", "Kredit", "number"),
      f("memo", "Keterangan")
    ]
  ),

  chart_of_accounts: moduleDef(
    "Daftar Akun",
    "Akuntansi",
    ["admin", "finance", "owner"],
    [
      f("kode", "Kode Akun", "text", true),
      f("nama", "Nama Akun", "text", true),
      f("kategori", "Kategori Akun"),
      f("saldoNormal", "Saldo Normal"),
      f("status", "Status")
    ]
  ),

  /* ===================================================
     ARMADA DAN PERAWATAN
  =================================================== */

  warehouse: moduleDef(
    "Stok Sparepart",
    "Armada",
    ["admin", "operasional", "owner"],
    [
      f("kode", "Kode Barang"),
      f("nama", "Nama Barang"),
      f("stok", "Stok", "number"),
      f("satuan", "Satuan"),
      f("minimum", "Stok Minimum", "number")
    ]
  ),

  repairs: moduleDef(
    "Perbaikan Armada",
    "Armada",
    ["admin", "operasional", "owner"],
    [
      f("tanggal", "Tanggal", "date"),
      f("armada", "Armada"),
      f("keluhan", "Keluhan"),
      f("tindakan", "Tindakan"),
      f("biaya", "Biaya", "number"),
      f("status", "Status")
    ]
  ),

  /* ===================================================
     LAPORAN DAN ADMINISTRASI
  =================================================== */

  reports: moduleDef(
    "Laporan & Analitik",
    "Laporan",
    ["admin", "finance", "owner"]
  ),

  users: moduleDef(
    "Manajemen User",
    "Administrasi",
    ["admin"]
  ),

  company_settings: moduleDef(
    "Pengaturan Perusahaan",
    "Administrasi",
    ["admin"]
  ),

  audit_logs: moduleDef(
    "Log Aktivitas",
    "Administrasi",
    ["admin", "owner"]
  )
};

/* =====================================================
   RELASI ANTARMODUL

   Metadata ini belum mengubah CRUD lama.
   Tahap UI berikutnya akan menggunakan relasi ini
   untuk membuat dropdown dan penyimpanan ID.
===================================================== */

export const relations = {

  delivery_orders: {
    customerId: {
      target: "customers",
      displayField: "nama",
      legacyField: "customer",
      label: "Customer"
    },
    productId: {
      target: "products",
      displayField: "nama",
      legacyField: "produk",
      label: "Produk"
    },
    fleetId: {
      target: "internal_fleet",
      displayField: "unit",
      legacyField: "armada",
      label: "Armada Internal"
    },
    vendorId: {
      target: "vendors",
      displayField: "nama",
      legacyField: "armada",
      label: "Vendor Angkut"
    },
    driverId: {
      target: "drivers",
      displayField: "nama",
      legacyField: "driver",
      label: "Driver"
    }
  },

  purchases: {
    supplierId: {
      target: "suppliers",
      displayField: "nama",
      legacyField: "supplier",
      label: "Supplier"
    },
    productId: {
      target: "products",
      displayField: "nama",
      legacyField: "produk",
      label: "Produk"
    }
  },

  sales: {
    customerId: {
      target: "customers",
      displayField: "nama",
      legacyField: "customer",
      label: "Customer"
    },
    productId: {
      target: "products",
      displayField: "nama",
      legacyField: "produk",
      label: "Produk"
    }
  },

  invoices: {
    customerId: {
      target: "customers",
      displayField: "nama",
      legacyField: "customer",
      label: "Customer"
    }
  },

  payments: {
    invoiceId: {
      target: "invoices",
      displayField: "nomor",
      label: "Invoice"
    }
  },

  vendor_bills: {
    vendorId: {
      target: "vendors",
      displayField: "nama",
      legacyField: "vendor",
      label: "Vendor"
    }
  },

  driver_advances: {
    driverId: {
      target: "drivers",
      displayField: "nama",
      legacyField: "driver",
      label: "Driver"
    },
    deliveryOrderId: {
      target: "delivery_orders",
      displayField: "nomor",
      legacyField: "nomorDO",
      label: "Delivery Order"
    }
  },

  goods_receipts: {
    supplierId: {
      target: "suppliers",
      displayField: "nama",
      legacyField: "supplier",
      label: "Supplier"
    },
    productId: {
      target: "products",
      displayField: "nama",
      legacyField: "produk",
      label: "Produk"
    },
    purchaseId: {
      target: "purchases",
      displayField: "nomor",
      legacyField: "referensi",
      label: "Pembelian"
    },
    warehouseId: {
      target: "warehouses",
      displayField: "nama",
      legacyField: "lokasi",
      label: "Lokasi"
    }
  },

  stock_movements: {
    itemId: {
      target: "stock_items",
      displayField: "nama",
      legacyField: "barang",
      label: "Barang"
    },
    sourceWarehouseId: {
      target: "warehouses",
      displayField: "nama",
      legacyField: "lokasiAsal",
      label: "Lokasi Asal"
    },
    destinationWarehouseId: {
      target: "warehouses",
      displayField: "nama",
      legacyField: "lokasiTujuan",
      label: "Lokasi Tujuan"
    }
  },

  repairs: {
    fleetId: {
      target: "internal_fleet",
      displayField: "unit",
      legacyField: "armada",
      label: "Armada"
    }
  }
};

/* =====================================================
   WORKFLOW TRANSAKSI
===================================================== */

export const workflows = {

  transportir: {
    sourceModule: "delivery_orders",
    completionStatus: "Selesai",
    invoiceModule: "invoices",
    invoiceReference: "deliveryOrderId",
    invoiceTrigger: "delivery_completed"
  },

  keagenan: {
    sourceModule: "sales",
    deliveryModule: "delivery_orders",
    completionStatus: "Selesai",
    invoiceModule: "invoices",
    invoiceReference: "saleId",
    invoiceTrigger: "delivery_completed"
  },

  purchases: {
    sourceModule: "purchases",
    receiptModule: "goods_receipts",
    stockMovementModule: "stock_movements"
  },

  payments: {
    sourceModule: "payments",
    invoiceModule: "invoices",
    updateInvoiceBalance: true
  }
};

/* =====================================================
   STATUS TRANSAKSI
===================================================== */

export const transactionStatuses = {
  general: [
    "Draft",
    "Diproses",
    "Selesai",
    "Dibatalkan"
  ],

  delivery: [
    "Draft",
    "Menunggu Penugasan",
    "Dalam Perjalanan",
    "Terkirim",
    "Selesai",
    "Dibatalkan"
  ],

  invoice: [
    "Belum Bayar",
    "Sebagian",
    "Lunas",
    "Dibatalkan"
  ],

  stock: [
    "Draft",
    "Posting",
    "Dibatalkan"
  ]
};

/* =====================================================
   VALIDASI DASAR

   Dipakai oleh tahap UI dan database berikutnya.
===================================================== */

export function validateRecord(moduleKey, data) {
  const definition = modules[moduleKey];

  if (!definition) {
    return {
      valid: false,
      errors: ["Modul tidak ditemukan."]
    };
  }

  const errors = [];

  for (const field of definition.fields) {
    const value = data?.[field.key];

    if (
      field.required &&
      (
        value === undefined ||
        value === null ||
        String(value).trim() === ""
      )
    ) {
      errors.push(`${field.label} wajib diisi.`);
      continue;
    }

    if (
      field.type === "number" &&
      value !== undefined &&
      value !== null &&
      value !== ""
    ) {
      if (!Number.isFinite(Number(value))) {
        errors.push(`${field.label} harus berupa angka.`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/* =====================================================
   PEMERIKSAAN HAK AKSES UI

   Ini hanya pemeriksaan tampilan.
   Firebase Rules tetap menjadi pengaman utama.
===================================================== */

export function canAccessModule(role, moduleKey) {
  const definition = modules[moduleKey];

  if (!definition || !role) {
    return false;
  }

  return definition.roles.includes(role);
}

export function getModulesByRole(role) {
  return Object.entries(modules)
    .filter(([key]) => canAccessModule(role, key))
    .map(([key, definition]) => ({
      key,
      ...definition
    }));
}

/* =====================================================
   UTILITAS RELASI
===================================================== */

export function getModuleRelations(moduleKey) {
  return relations[moduleKey] || {};
}

export function getRelationTargets(moduleKey) {
  return Object.values(getModuleRelations(moduleKey))
    .map(relation => relation.target);
}

/* =====================================================
   PEMERIKSAAN DATA LEGACY
===================================================== */

export function getLegacyCompatibility() {
  return {
    preservedModules: [
      "internal_fleet",
      "vendors",
      "drivers",
      "customers",
      "products",
      "delivery_orders",
      "purchases",
      "sales",
      "invoices",
      "payments",
      "vendor_bills",
      "driver_adv
