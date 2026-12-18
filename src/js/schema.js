// Field metadata dipakai bersama oleh form, tabel, dan validasi dasar.
const f=(key,label,type="text",required=false)=>({key,label,type,required});
export const modules = {
  dashboard:{label:"Dashboard",group:"Utama",roles:["admin","operasional","finance","owner"]},
  internal_fleet:{label:"Armada Internal",group:"Operasional",roles:["admin","operasional","owner"],fields:[f("unit","Nomor Polisi","text",true),f("jenis","Jenis Armada", "text",true),f("kim","Masa Berlaku KIM","date"),f("keur","Masa Berlaku KEUR","date"),f("stnk","Masa Berlaku STNK","date"),f("tera","Masa Berlaku Tera","date"),f("status","Status")]},
  vendors:{label:"Vendor",group:"Master Data",roles:["admin","operasional","owner"],fields:[f("nama","Nama Vendor","text",true),f("kontak","Kontak"),f("status","Status")]},
  drivers:{label:"Driver",group:"Operasional",roles:["admin","operasional","owner"],fields:[f("nama","Nama Driver","text",true),f("sim","Masa Berlaku SIM","date"),f("hsse","Masa Berlaku HSSE","date"),f("idcard","Masa Berlaku ID Card","date"),f("telepon","No. HP")]},
  customers:{label:"Customer ",group:"Komersial",roles:["admin","finance","owner"],fields:[f("nama","Nama Customer","text",true),f("nomorCustomer","Nomor Customer","number",false),f("alamat","Alamat Customer"),f("status","Status")]},
  customer_destinations: {
  label: "Tujuan Customer",
  group: "Master Data",
  roles: ["admin", "operasional", "finance", "owner"],
  fields: [
    f("customerId", "Customer", "text", true),
    f("namaTujuan", "Nama Tujuan", "text", true),
    f("alamat", "Alamat Tujuan"),
     f("tarif", "Tarif Angkut/Liter", "number", true),
    f("status", "Status")
  ]
},
  products:{label:"Produk BBM",group:"Komersial",roles:["admin","finance","owner"],fields:[f("kode","Kode Produk","text",true),f("nama","Nama Produk","text",true),f("satuan","Satuan"),f("status","Status")]},
  delivery_orders:{label:"Delivery Order",group:"Transaksi",roles:[],fields:[f("nomor","Nomor DO / SJ","text",true),f("tanggal","Tanggal","date",true),f("customer","Customer","text",true),f("tujuan","Tujuan"),f("produk","Produk BBM"),f("qty","Quantity (Liter)","number",true),f("armada","Armada / Vendor"),f("driver","Driver"),f("status","Status")]},
  surat_jalan: {
  label: "Surat Jalan",
  group: "Transaksi",
  roles: ["admin", "operasional", "finance", "owner"],
  fields: [
    f("nomor", "Nomor Surat Jalan", "text", true),
    f("tanggal", "Tanggal Surat Jalan", "date", true),
    f("jenisLayanan", "Jenis Layanan", "text", true),
    f("jenisArmada", "Jenis Armada", "text", true),
    f("internalFleetId", "Armada Internal"),
    f("vendorId", "Vendor"),
    f("vendorFleetId", "Armada Vendor"),
    f("driverId", "Pengemudi"),
    f("status", "Status")
  ]
},
  penebusan_bbm: {
  label: "Penebusan BBM",
  group: "Transaksi",
  roles: ["admin", "operasional", "finance", "owner"],
  fields: [
    f("nomor", "Nomor Penebusan", "text", true),
    f("tanggal", "Tanggal Penebusan", "date", true),
    f("supplier", "Supplier / Pertamina", "text", true),
    f("produk", "Produk BBM", "text", true),
    f("qty", "Jumlah Penebusan (Liter)", "number", true),
    f("harga", "Harga per Liter", "number", true),
    f("nomorSO", "Nomor SO"),
    f("ppnRate", "PPN (%)", "number"),
    f("pbbkbRate", "PBBKB (%)", "number"),
    f("subtotal", "Subtotal", "number"),
    f("ppn", "PPN", "number"),
    f("pbbkb", "PBBKB", "number"),
    f("total", "Total", "number"),
    f("status", "Status")
  ]
},
  purchases:{label:"Pembelian BBM",group:"Transaksi",roles:["admin","finance","owner"],fields:[f("nomor","Nomor Pembelian","text",true),f("tanggal","Tanggal","date",true),f("supplier","Supplier","text",true),f("produk","Produk"),f("qty","Quantity (Liter)","number",true),f("harga","Harga / Liter","number",true),f("subtotal","Subtotal","number"),f("ppnRate","Tarif PPN (%)","number"),f("pbbkbRate","Tarif PBBKB (%)","number"),f("ppn","PPN","number"),f("pbbkb","PBBKB","number"),f("total","Total","number"),f("status","Status")]},
  sales:{label:"Penjualan BBM",group:"Transaksi",roles:["admin","finance","owner"],fields:[f("nomor","Nomor Penjualan","text",true),f("tanggal","Tanggal","date",true),f("customer","Customer","text",true),f("produk","Produk"),f("qty","Quantity (Liter)","number",true),f("harga","Harga / Liter","number",true),f("subtotal","Subtotal","number"),f("ppnRate","Tarif PPN (%)","number"),f("pbbkbRate","Tarif PBBKB (%)","number"),f("ppn","PPN","number"),f("pbbkb","PBBKB","number"),f("total","Total","number"),f("status","Status")]},
  invoices:{label:"Invoice",group:"Keuangan",roles:["admin","finance","owner"],fields:[f("nomor","Nomor Invoice","text",true),f("tanggal","Tanggal","date",true),f("customer","Customer","text",true),f("referensi","Referensi DO / Penjualan"),f("subtotal","Subtotal","number"),f("ppn","PPN","number"),f("pajakLain","Pajak Tambahan (+/-)","number"),f("total","Total","number"),f("jatuhTempo","Jatuh Tempo","date"),f("status","Status Bayar")]},
  payments:{label:"Pembayaran Customer",group:"Keuangan",roles:["admin","finance","owner"],fields:[f("tanggal","Tanggal","date",true),f("invoiceId","ID Invoice","text",true),f("metode","Metode"),f("jumlah","Jumlah","number",true),f("catatan","Catatan")]},
  vendor_bills:{label:"Tagihan Vendor",group:"Keuangan",roles:["admin","finance","owner"],fields:[f("tanggal","Tanggal","date",true),f("vendor","Vendor"),f("nomor","No. Tagihan"),f("jumlah","Jumlah","number"),f("status","Status")]},
  driver_advances:{label:"Uang Jalan Driver",group:"Keuangan",roles:["admin","finance","owner"],fields:[f("tanggal","Tanggal","date",true),f("driver","Driver"),f("nomorDO","Nomor DO"),f("jumlah","Jumlah","number"),f("status","Status")]},
  expenses:{label:"Pengeluaran",group:"Keuangan",roles:["admin","finance","owner"],fields:[f("tanggal","Tanggal","date",true),f("kategori","Kategori"),f("deskripsi","Deskripsi"),f("jumlah","Jumlah","number",true),f("lini","Lini Bisnis")]},
  journals:{label:"Jurnal Akuntansi",group:"Akuntansi",roles:["admin","finance","owner"],fields:[f("tanggal","Tanggal","date",true),f("nomor","Nomor Jurnal"),f("akun","Akun","text",true),f("debit","Debit","number"),f("kredit","Kredit","number"),f("memo","Keterangan")]},
  warehouse:{label:"Stok Sparepart",group:"Armada",roles:["admin","operasional","owner"],fields:[f("kode","Kode Barang"),f("nama","Nama Barang"),f("stok","Stok","number"),f("satuan","Satuan"),f("minimum","Stok Minimum","number")]},
  repairs:{label:"Perbaikan Armada",group:"Armada",roles:["admin","operasional","owner"],fields:[f("tanggal","Tanggal","date"),f("armada","Armada"),f("keluhan","Keluhan"),f("tindakan","Tindakan"),f("biaya","Biaya","number"),f("status","Status")]},
  reports:{label:"Laporan & Analitik",group:"Laporan",roles:["admin","finance","owner"]},
  users:{label:"Manajemen User",group:"Administrasi",roles:["admin"]},
  company_settings:{label:"Pengaturan Perusahaan",group:"Administrasi",roles:["admin"]}
};
export const roleNames={admin:"Admin",operasional:"Operasional",finance:"Finance",owner:"Owner"};
/* =====================================================
   NRE ERP CONFIGURATION
   COMPATIBILITY PATCH V1
   Tidak mengubah modules dan roleNames lama.
===================================================== */

export const ERP_CONFIG = {
  systemName: "NRE Management System",
  version: "2.1",

  databaseRoot: "NRE_SYSTEM_DB_V2",

  businessLines: {
    transportir: true,
    keagenan: true
  },

  invoice: {
    mode: "automatic",
    transportirTrigger: "delivery_completed",
    keagenanTrigger: "delivery_completed",
    preventDuplicate: true
  },

  inventory: {
    modes: ["direct_drop", "stock"],
    defaultMode: "direct_drop",
    trackMovements: true
  },

  tax: {
    mode: "configurable",
    useEffectiveDate: true
  },

  currency: "IDR",
  quantityUnit: "liter"
};

/* =====================================================
   RELASI DATA ERP
   ID menjadi referensi utama.
   Field teks lama tetap dipertahankan.
===================================================== */

export const erpRelations = {
  delivery_orders: {
    customerId: {
      target: "customers",
      displayField: "nama",
      legacyField: "customer"
    },
    destinationId: {
      target: "customer_destinations",
      displayField: "namaTujuan",
      legacyField: "tujuan"
    },
    productId: {
      target: "products",
      displayField: "nama",
      legacyField: "produk"
    },
    fleetId: {
      target: "internal_fleet",
      displayField: "unit",
      legacyField: "armada"
    },
    vendorId: {
      target: "vendors",
      displayField: "nama",
      legacyField: "armada"
    },
    driverId: {
      target: "drivers",
      displayField: "nama",
      legacyField: "driver"
    }
  },

  customer_destinations: {
    customerId: {
      target: "customers",
      displayField: "nama"
    }
  },

  // Armada Vendor
  vendor_fleet: {
    vendorId: {
      target: "vendors",
      displayField: "nama"
    }
  },

  // Kompartemen Armada Internal
  internal_fleet_compartments: {
    fleetId: {
      target: "internal_fleet",
      displayField: "unit"
    }
  },

  // Kompartemen Armada Vendor
  vendor_fleet_compartments: {
    fleetId: {
      target: "vendor_fleet",
      displayField: "unit"
    }
  },

  // Relasi Surat Jalan
  surat_jalan: {
    internalFleetId: {
      target: "internal_fleet",
      displayField: "unit",
      legacyField: "armada"
    },
    vendorFleetId: {
      target: "vendor_fleet",
      displayField: "unit",
      legacyField: "armada"
    },
    vendorId: {
      target: "vendors",
      displayField: "nama"
    },
    driverId: {
      target: "drivers",
      displayField: "nama",
      legacyField: "driver"
    }
  },

  purchases: {
    supplierId: {
      target: "suppliers",
      displayField: "nama",
      legacyField: "supplier"
    },
    productId: {
      target: "products",
      displayField: "nama",
      legacyField: "produk"
    }
  },

  sales: {
    customerId: {
      target: "customers",
      displayField: "nama",
      legacyField: "customer"
    },
    productId: {
      target: "products",
      displayField: "nama",
      legacyField: "produk"
    }
  },

  invoices: {
    customerId: {
      target: "customers",
      displayField: "nama",
      legacyField: "customer"
    }
  },

  payments: {
    invoiceId: {
      target: "invoices",
      displayField: "nomor"
    }
  },

  vendor_bills: {
    vendorId: {
      target: "vendors",
      displayField: "nama",
      legacyField: "vendor"
    }
  },

  driver_advances: {
    driverId: {
      target: "drivers",
      displayField: "nama",
      legacyField: "driver"
    },
    deliveryOrderId: {
      target: "delivery_orders",
      displayField: "nomor",
      legacyField: "nomorDO"
    }
  }
};
export const erpWorkflows = {
  transportir: {
    source: "delivery_orders",
    completionStatus: "Selesai",
    invoiceTarget: "invoices",
    invoiceReferenceField: "deliveryOrderId"
  },

  keagenan: {
    source: "sales",
    deliverySource: "delivery_orders",
    completionStatus: "Selesai",
    invoiceTarget: "invoices",
    invoiceReferenceField: "saleId"
  },

  purchasing: {
    source: "purchases",
    receiptTarget: "goods_receipts",
    stockMovementTarget: "stock_movements"
  },

  inventory: {
    directDrop: true,
    stockManagement: true,
    movementLedger: true
  },

  payment: {
    source: "payments",
    invoiceTarget: "invoices",
    updateBalance: true
  }
};

/* =====================================================
   STATUS TRANSAKSI
===================================================== */

export const erpStatuses = {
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

  inventory: [
    "Draft",
    "Posting",
    "Dibatalkan"
  ]
};

/* =====================================================
   MODUL ERP TAMBAHAN
   Hanya metadata, belum masuk menu CRUD lama.
===================================================== */

export const erpAdditionalModules = {
  suppliers: {
    label: "Supplier BBM",
    group: "Komersial"
  },

  tariffs: {
    label: "Master Tarif",
    group: "Komersial"
  },

  warehouses: {
    label: "Lokasi Persediaan",
    group: "Persediaan"
  },

  stock_items: {
    label: "Master Persediaan",
    group: "Persediaan"
  },

  goods_receipts: {
    label: "Penerimaan Barang",
    group: "Persediaan"
  },

  stock_movements: {
    label: "Mutasi Persediaan",
    group: "Persediaan"
  },

  tax_configs: {
    label: "Konfigurasi Pajak",
    group: "Keuangan"
  },

  chart_of_accounts: {
    label: "Daftar Akun",
    group: "Akuntansi"
  },

  internal_fleet_compartments: {
    label: "Kompartemen Armada Internal",
    group: "Armada"
  },

  vendor_fleet: {
    label: "Armada Vendor",
    group: "Operasional"
  },

  vendor_fleet_compartments: {
    label: "Kompartemen Armada Vendor",
    group: "Operasional"
  },
  surat_jalan_details: {
  label: "Detail Kompartemen Surat Jalan",
  group: "Transaksi"
}
};
/* =====================================================
   UTILITAS RELASI
===================================================== */

export function getErpRelations(moduleKey) {
  return erpRelations[moduleKey] || {};
}

export function getErpRelationTargets(moduleKey) {
  return Object.values(getErpRelations(moduleKey))
    .map(item => item.target);
}

/* =====================================================
   VALIDASI DATA ERP
===================================================== */

export function validateErpNumber(value, label) {
  const numberValue = Number(value);

  if (
    value === "" ||
    value === null ||
    value === undefined ||
    !Number.isFinite(numberValue)
  ) {
    return {
      valid: false,
      message: `${label} harus berupa angka yang valid.`
    };
  }

  return {
    valid: true,
    value: numberValue
  };
}

/* =====================================================
   PEMERIKSAAN ROLE
===================================================== */

export function erpCanAccess(role, allowedRoles = []) {
  return allowedRoles.includes(role);
}

/* =====================================================
   KOMPATIBILITAS DATABASE
===================================================== */

export const ERP_MIGRATION = {
  databaseRoot: "NRE_SYSTEM_DB_V2",

  preserveLegacyModules: true,
  preserveLegacyFields: true,

  automaticMigration: false,
  automaticDeletion: false,
  resetDatabase: false
};
