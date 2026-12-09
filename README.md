# Global Aviation Attendance System V1.2 — Firebase production candidate

Target tunggal: **e-project-aviation**. Namespace: `global-aviation-attendance`.
Tidak ada koneksi ke database Transwisata. Versi preview V1.1 tetap terpisah.
Belum di-deploy; jangan gunakan untuk absensi resmi sebelum uji penerimaan.

## 1. Firebase Console
Buka https://console.firebase.google.com/project/e-project-aviation/overview
Pastikan project ID benar. Jika project ini sudah memuat aplikasi lain, **jangan mengganti
rules, indexes, atau Hosting yang sudah ada**. Gabungkan rules dengan konfigurasi yang
ada dan audit wildcard permisif (rules Firebase bersifat OR); pilih hosting site terpisah
jika diperlukan. Paket rules ini dimaksudkan untuk project khusus Global Aviation.

- Authentication > Sign-in method > Email/Password > Enable. Jangan aktifkan anonymous.
  Authorized domains: domain Hosting dan domain produksi yang sah.
- Firestore Database > Create database > Production mode. Pilih lokasi secara hati-hati;
  Jakarta (asia-southeast2) bila tersedia dan belum ada database. Jangan membuat ulang database.
- Storage > Get started. Gunakan bucket e-project-aviation.firebasestorage.app, bukan bucket
  Transwisata. Aktifkan Blaze jika disyaratkan; Cloud Functions memerlukan billing Blaze.
  Pasang budget alert (bukan batas biaya keras).
- Project settings > Your apps: cocokkan appId dan konfigurasi Web yang diberikan. Analytics
  measurementId disimpan tetapi Analytics tidak diaktifkan otomatis, guna membatasi telemetri
  karyawan. Aplikasi memakai Authentication, Firestore, Storage dan Functions.
- Aktifkan email enumeration protection dan kebijakan password; minimal 6 karakter sesuai
  UI lama, rekomendasi operasional 12+ karakter unik. Jangan bagikan password di chat.

## 2. Instalasi dan deployment (terminal lokal)
Pastikan Node.js 22, npm, Firebase CLI dan Google Cloud CLI tersedia, serta hak IAM deployment.
Ekstrak ZIP, buka folder GA_Production. Jangan jalankan perintah untuk project lain.
```sh
npx -y firebase-tools@latest login
npx -y firebase-tools@latest projects:list
cd functions
npm install
cd ..
npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes,storage --project e-project-aviation
npx -y firebase-tools@latest deploy --only functions:attendanceAccount,functions:attendanceWrite --project e-project-aviation
npx -y firebase-tools@latest deploy --only hosting --project e-project-aviation
```
Jalankan perintah deploy hanya setelah memastikan tidak ada rules / Hosting lain yang
akan ditimpa. Jika shared project, merge dulu dan review sebelum deploy. Tunggu indeks siap.
Untuk unduhan foto via SDK getBlob, konfigurasi CORS bucket dari folder paket:
```sh
gcloud storage buckets update gs://e-project-aviation.firebasestorage.app --cors-file=cors.json
```
Jika custom domain, tambahkan origin HTTPS yang tepat ke cors.json; jangan gunakan "*".
Jika CORS existing, merge terlebih dahulu.

## 3. Admin pertama
Di Authentication > Users > Add user, buat email alias berikut untuk username `admin`:
**u-61646d696e@attendance.global-aviation.invalid**.
Masukkan password kuat pilihan Anda. Alias bukan alamat mailbox; reset dilakukan oleh admin.
Tidak ada password default. Jangan memakai akun Auth existing aplikasi lain.
Gunakan kredensial Google Cloud yang berwenang dan jangan menyimpan private key di public/:
```sh
gcloud auth application-default login
cd functions
node bootstrap.js admin admin
cd ..
```
Bootstrap hanya mengubah custom claims akun alias yang sudah ada. Untuk admin berita,
buat akun alias sesuai hex UTF-8 username, lalu `node bootstrap.js USERNAME news_admin`.
Contoh username `berita` => u-626572697461@attendance.global-aviation.invalid.
Login kembali setelah claims dipasang. Buka https://e-project-aviation.web.app setelah hosting.
Admin mendaftarkan karyawan melalui menu aplikasi. Username email juga dipetakan menjadi
SHA-256 alias; login memakai username asli, bukan alias. Jangan aktifkan pendaftaran bebas
melalui antarmuka; akun Auth tanpa claims tenant tidak dapat mengakses data.

## 4. Pengaturan aplikasi
- Admin > PERUSAHAAN: unggah logo, pilih bentuk, simpan. Logo publik hanya untuk branding:
  jangan unggah gambar yang berisi informasi pribadi. Manifest dinamis dan ikon fallback
  disediakan; perangkat yang sudah menginstal PWA mungkin perlu instal ulang.
- Tambah nama kantor, latitude, longitude, radius dalam meter (1–100000). Maksimum 30 lokasi.
  Tidak ada koordinat kantor default. Absensi tidak tersedia sampai lokasi disimpan.
- Karyawan dapat absensi di luar radius dengan alasan, sesuai alur V1.1. Server menghitung
  ulang jarak Haversine, menggunakan waktu server, dan menolak sesi ganda melalui transaksi.
  GPS yang dikirim browser dapat dimanipulasi; ini bukan jaminan anti-spoofing.
- Kamera/GPS membutuhkan HTTPS dan izin perangkat. Fitur cuti tetap menunggu URL Global
  Aviation yang sah. Jangan gunakan URL Transwisata.

## 5. Akses dan keamanan
Firestore: hanya pembacaan logo branding tanpa login; akun tanpa custom claims tidak
mendapat akses lain. Karyawan membaca profil pribadi, direktori terbatas, berita,
settings dan absensi/ucapan milik sendiri. Admin membaca data perusahaan. Admin berita
hanya membaca berita/settings. Semua penulisan dokumen melalui callable dengan validasi
tenant, peran, path, skema, ukuran, koordinat, dan sesi; tidak ada direct client writes.
Storage: gambar maksimal 5 MiB, MIME JPEG/PNG/WebP; baca foto absensi sendiri atau admin;
admin mengunggah foto direktori, admin berita mengunggah berita. Tidak ada akses anonim.
MIME bukan pemeriksaan isi file; tambahkan scanning bila dibutuhkan.
Password hanya disampaikan ke Firebase Auth, tidak disimpan Firestore. Profil direktori
tidak menyimpan username/password/email/signature/link pribadi.
Validator teks sementara menolak karakter < > " ' & untuk mengurangi risiko injeksi HTML
dari template lama; bila diperlukan, migrasikan renderer ke escaping kontekstual.
Foto yang gagal disimpan/terhapus dapat menjadi orphan di Storage; atur prosedur retensi.
Kebijakan retensi, audit aktivitas admin, App Check, perlindungan GPS spoofing, rate limiting
per akun, backup dan monitoring perlu disiapkan sebelum operasional skala besar.

## 6. Uji penerimaan wajib
- Login admin, berita, karyawan, dan akun tanpa claims; coba akses silang.
- Simpan logo dan radius, login ulang perangkat lain, periksa ikon PWA.
- Buat/edit/nonaktifkan atau hapus akun uji, ubah password, uji bulk import.
- Check-in/out dalam radius, di luar dengan alasan, double check-in, perangkat waktu salah.
- Baca riwayat pengguna sendiri dan admin, ekspor laporan, backup/restore, unggah foto.
- Uji tanggal lintas tengah malam, jadwal khusus, lembur, lokasi GPS gagal.
- Uji Firestore emulator: anonymous list/write ditolak, cross-user read ditolak, direct write
  ditolak, akun tanpa tenant ditolak. Uji Storage: cross-user, file >5MiB, MIME salah.
- Uji callable: role spoof, path di luar namespace, malformed payload, session replay.
- Review rules dan jalankan emulator / Rules Playground sebelum deploy.
Pemeriksaan saat pembuatan: sintaks JavaScript frontend dan backend lolos Node check.
Firebase CLI/emulator dan akses IAM project tidak tersedia pada sesi ini; rules belum
dikompilasi, autentikasi real, kamera, GPS, PWA dan cloud belum diuji end-to-end.
