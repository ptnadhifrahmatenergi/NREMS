# NREMS Cloudflare Worker – Tahap 2 (Integrasi Login Backend)

## Isi paket
- `worker.js`: backend login username/email, sesi bearer token, logout, cek sesi, rate-limit KV, verifikasi password lama dan upgrade ke PBKDF2.
- `wrangler.toml`: konfigurasi Worker. Binding mengikuti kode: `AUTH_KV` dan `RATE_KV`.
- `index.html`: frontend dengan login dan pemulihan sesi melalui Cloudflare Worker, tanpa Firebase Authentication.

## Konfigurasi Worker yang sudah ada
Nama: `nrems-auth-api`
URL: `https://nrems-auth-api.khoirularipin07.workers.dev`
Firebase RTDB: `https://nrems-25af9-default-rtdb.asia-southeast1.firebasedatabase.app`
Root data: `NRE_SYSTEM_DB_V1`

## Penting: batas tahap ini
Tahap ini baru memindahkan autentikasi dan sesi ke Worker. Operasi data ERP pada `index.html` (baca/tulis, realtime listener, seed, audit, notifikasi, transaksi, dan laporan yang membaca data) masih memakai Firebase Realtime Database SDK dari browser. Karena itu tahap ini BELUM memenuhi target akhir backend-only dan Firebase Rules belum boleh ditutup.

Jangan deploy ke pengguna operasional dan jangan mengubah Rules menjadi tertutup sampai seluruh operasi data browser dipindahkan ke endpoint Worker dan diuji.

## Binding dan variabel
Di Cloudflare Worker, pastikan KV binding:
- Variable name `AUTH_KV` terhubung ke namespace `NRE_AUTH` yang sudah ada.
- Variable name `RATE_KV` terhubung ke namespace `NRE_RATE` yang sudah ada.

Jangan membuat namespace baru jika namespace lama masih tersedia. Pada `wrangler.toml`, ganti placeholder ID dengan ID namespace yang benar sebelum deploy menggunakan Wrangler.

Variables:
- `FIREBASE_DATABASE_URL` = URL RTDB proyek.
- `ALLOWED_ORIGINS` = origin GitHub Pages yang tepat (scheme + host saja, tanpa path). Jangan gunakan `*`.

Secret:
- `FIREBASE_SERVICE_ACCOUNT_JSON` = JSON service account, dimasukkan sebagai Worker secret melalui CLI/dashboard. Jangan taruh di HTML, GitHub, atau chat.

## Endpoint
- `GET /api/health`
- `POST /api/auth/login` body `{ "identifier": "username-atau-email", "password": "..." }`
- `GET /api/auth/me` dengan `Authorization: Bearer <sessionToken>`
- `POST /api/auth/logout` dengan header yang sama

## Password lama
Login pertama yang berhasil akan menambahkan `passwordHash` PBKDF2 dan metadata pada profil. Field `password` lama sengaja dipertahankan agar data lama tidak dihapus sebelum migrasi seluruh akun diverifikasi. Jangan hapus field lama tanpa backup dan persetujuan.

## Langkah berikutnya sebelum backend-only
1. Bangun endpoint data Worker dengan matriks izin server untuk setiap role dan node.
2. Pindahkan seluruh read/write/transaction dan realtime listener browser ke Worker (realtime dapat menggunakan polling terkontrol atau mekanisme lain yang diuji).
3. Pindahkan seeding, rekonsiliasi DO/uang jalan/expenses, audit, notifikasi, dan seluruh operasi ERP.
4. Uji pada salinan data dan pastikan semua fitur/relasi tetap utuh.
5. Baru setelah lolos, cabut akses langsung browser dan tutup Firebase RTDB Rules.

Tidak ada node atau record yang dihapus/diganti oleh paket ini. Root tetap `NRE_SYSTEM_DB_V1`.
