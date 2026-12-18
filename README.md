# Media Detector Webapp (versi awal)

Aplikasi web lokal untuk mendeteksi gambar, video, dan audio dalam HTML halaman web publik. Tidak perlu npm install.

## Menjalankan di Windows
1. Pasang Node.js versi 20 atau yang lebih baru.
2. Ekstrak ZIP ini.
3. Buka CMD pada folder `media-detector-webapp`.
4. Jalankan `node server.js` atau `npm start`.
5. Buka http://localhost:3000 di browser.

## Fitur
- Masukkan URL halaman, klik Deteksi Media.
- Filter Semua/Gambar/Video/Audio.
- Preview gambar, tombol Unduh per media.
- Membaca tag img, video, audio, source, a, srcset dan metadata media tertentu.
- Support media publik langsung, ukuran unduhan maksimum 100 MB, HTML maksimum 5 MB.

## Batasan
- Tidak dapat mengakses konten login, DRM, streaming adaptif terenkripsi, media yang hanya muncul setelah JS berjalan, atau URL media tanpa akses publik.
- Situs bisa menolak permintaan otomatis atau tautan media sudah kedaluwarsa.
- Untuk keamanan aplikasi ini mendengarkan pada 127.0.0.1 saja. Jangan publikasikan server ini ke internet tanpa menambah keamanan seperti penguncian koneksi DNS dan pembatasan akses.
- Server memblokir host privat dan skema selain HTTP(S) secara dasar, tetapi belum diaudit untuk penggunaan produksi.
- Jangan mengunduh konten tanpa hak/izin.
