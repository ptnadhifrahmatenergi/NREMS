# NRE ERP Management System — Structured Starter

## Isi proyek
- `index.html`: entry point.
- `src/css/app.css`: stylesheet.
- `src/js/firebase.js`: konfigurasi Firebase.
- `src/js/schema.js`: definisi modul dan field.
- `src/js/db.js`: akses Realtime Database dan audit.
- `src/js/finance.js`: kalkulasi pajak, pembayaran, dan ringkasan laba/rugi.
- `src/js/ui.js`: navigasi, dashboard, CRUD, laporan.
- `src/js/main.js`: autentikasi dan bootstrap.
- `firebase/database.rules.json`: contoh aturan keamanan awal.

## Persiapan
1. Buat backup database Firebase lama.
2. Buat project Firebase atau gunakan project NRE yang sudah ada.
3. Aktifkan Authentication > Email/Password.
4. Aktifkan Realtime Database.
5. Salin konfigurasi Web App Firebase ke `src/js/firebase.js`.
6. Deploy `firebase/database.rules.json` melalui Realtime Database > Rules.
7. Buat akun admin pertama di Authentication.
8. Buat profil admin pada node `NRE_SYSTEM_DB_V2/users/{UID}` melalui Firebase Console:
   ```json
   {
     "nama": "Administrator",
     "email": "admin@perusahaan.co.id",
     "role": "admin",
     "active": true
   }
   ```
9. Jalankan menggunakan local web server (mis. VS Code Live Server atau XAMPP). Jangan membuka `index.html` langsung dengan `file://`.

## Struktur database
Semua data versi baru berada di bawah `NRE_SYSTEM_DB_V2`. Versi ini sengaja tidak menimpa node lama `NRE_SYSTEM_DB_V1`.

## Catatan keamanan wajib
- Firebase Web API key bukan password database. Keamanan ditentukan oleh Authentication dan Security Rules.
- Rules yang disediakan membatasi pembacaan per role dan harus diuji di Firebase Rules Playground sebelum data nyata digunakan.
- Untuk produksi, proses pembuatan akun, perubahan role, deaktivasi akun, dan transaksi finansial kritis sebaiknya dipindahkan ke Cloud Functions/servis backend dengan validasi otorisasi di server.
- Jangan mengizinkan client membuat dirinya sendiri menjadi `admin`.
- Rules Realtime Database tidak otomatis menerapkan semua pembatasan field. Tambahkan validasi skema dan aturan per-path lebih rinci sebelum go-live.
- Data lama V1 tidak dimigrasikan otomatis. Lakukan migrasi terkontrol setelah backup dan pemetaan data.

## Batasan fitur pada starter ini
Starter mencakup login, role UI, CRUD dasar modul, ekspor CSV, dashboard, pengaturan perusahaan, pembayaran yang memperbarui saldo invoice (catatan pembayaran bersifat append-only pada UI), dan laporan estimasi. Ini belum merupakan ERP akuntansi siap audit/PSAK. Belum tersedia rekonsiliasi bank, HPP persediaan, jurnal otomatis berpasangan per transaksi, approval berjenjang, upload Storage, GPS tracking, notifikasi jatuh tempo, backup otomatis, dan PDF invoice final.

## Rekomendasi sebelum produksi
1. Tambahkan Cloud Functions untuk posting invoice/pembayaran/jurnal secara atomik.
2. Tambahkan audit trail immutable dan soft delete.
3. Terapkan approval DO, invoice, pembayaran, dan pengeluaran.
4. Terapkan perhitungan PPN/PBBKB sesuai aturan dan perlakuan transaksi yang berlaku.
5. Uji role satu per satu dengan akun non-admin.
6. Uji backup/restore dan lakukan UAT dengan data dummy.
