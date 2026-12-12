# Manual Testing — PomoPond Beta 0.3.0-B

Visit Friend's Tank · Duo Timer · Host/Joint YouTube Music · Headset Avatars

Centang `[x]` setiap kasus yang lulus. Jika gagal, catat ID kasus, apa yang terjadi, dan
screenshot/console log (F12 → Console).

---

## 0. Persiapan

| Kebutuhan | Keterangan |
|---|---|
| Akun **A** (host) | Punya beberapa ikan di tank (idealnya ada 1 ikan Shiny). |
| Akun **B** (visitor) | Sudah **berteman (accepted)** dengan A. |
| Akun **C** (opsional) | **Bukan** teman A — untuk tes keamanan. |
| Akun **D** (opsional) | Teman A, untuk tes "telat join Duo". |
| 2 browser terpisah | Mis. Chrome (A) dan Firefox / Chrome Incognito (B). Tab biasa di browser yang sama **berbagi login**, jadi tidak bisa dipakai untuk 2 akun. |
| Audio | Headphone / speaker menyala di kedua browser. |
| YouTube | API key aktif (untuk search) atau siapkan 3–4 link video YouTube **tunggal** (bukan playlist). |

Sebelum mulai:

- [ ] `supabase/schema.sql` versi 0.3.0-B sudah dijalankan di SQL Editor **tanpa error**.
- [ ] Bagian **DB** di bawah lulus.
- [ ] Frontend terbaru sudah di-deploy / `npm run dev` berjalan, dan judul menampilkan
      "Beta v0.3.0-B".

> Tips: untuk tes Duo, pakai preset **15 menit** supaya tidak terlalu lama.

---

## DB. Pengecekan database (Supabase SQL Editor)

| ID | Langkah | Hasil yang diharapkan | Lulus |
|---|---|---|---|
| DB-01 | `select to_regclass('realtime.messages') as tabel;` | Mengembalikan `realtime.messages` (bukan `NULL`). | [ ] |
| DB-02 | `select policyname, cmd from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname like 'PomoPond%';` | 2 baris: `PomoPond tank rooms: receive` (SELECT) dan `PomoPond tank rooms: send` (INSERT). | [ ] |
| DB-03 | `select policyname from pg_policies where tablename = 'game_saves';` | Ada `Friends can view game saves`. | [ ] |
| DB-04 | `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'game_saves' and column_name like 'time_zone%';` | **0 baris** (time zone sudah pindah ke tabel privat). | [ ] |
| DB-05 | RLS sebagai akun lain — lihat skrip di bawah tabel. | Sebagai **C**: hanya save milik C. Sebagai **B**: save B dan A. UPDATE: error `permission denied`. | [ ] |

Skrip DB-05 (ganti UUID; UUID user ada di Authentication → Users):

```sql
begin;
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'UUID_AKUN_C', 'role', 'authenticated')::text, true);
select user_id from public.game_saves;          -- harus hanya UUID_AKUN_C
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', 'UUID_AKUN_B', 'role', 'authenticated')::text, true);
select user_id from public.game_saves;          -- harus UUID B dan UUID A
update public.game_saves set gold = 999999;     -- harus error: permission denied
rollback;
```

---

## V. Mengunjungi tank teman

| ID | Langkah | Hasil yang diharapkan | Lulus |
|---|---|---|---|
| V-01 | B buka tab **Friends**. | Di samping A ada tombol **Visit Tank** (ikon mata). Teman yang masih *pending* **tidak** punya tombol ini. | [ ] |
| V-02 | A **menutup** game. B klik **Visit Tank** pada A. | Banner **"Visiting A's Tank"** + tombol **"Return to My Tank"**. Badge **"Offline — Read-Only View"**. Aquarium menampilkan ikan A (termasuk Shiny). Tidak ada bar peserta, tidak ada Duo / Listen Along. | [ ] |
| V-03 | (Lanjutan V-02) A membuka game dan masuk ke tank-nya sendiri. | Dalam beberapa detik badge B berubah ke **"Online — Live Co-op"** dan muncul bar **"Live room · 2 here"** dengan A (label **Host**) dan B ("You"). | [ ] |
| V-04 | Lihat layar A. | A (tanpa berkunjung ke mana pun) juga melihat bar **Live room** dengan dirinya dan B. | [ ] |
| V-05 | A memindahkan ikan / melepas ikan / menetaskan telur. | Tank yang dilihat B ikut berubah (reload otomatis) tanpa B perlu refresh. | [ ] |
| V-06 | A menutup tab game. | Di B, dalam beberapa detik badge kembali **"Offline — Read-Only View"**; fitur Duo / musik room hilang. Ikan A tetap terlihat. | [ ] |
| V-07 | B klik **Return to My Tank**. | Kembali ke ikan milik B sendiri; banner hilang. Di layar A, B hilang dari bar peserta. | [ ] |
| V-08 | B berpindah cepat: Visit A → Return → Visit A lagi (klik cepat). | Berakhir di tank terakhir yang dipilih, tanpa error / badge macet di "Connecting…". | [ ] |
| V-09 | (Opsional, akun C) C tidak bisa melihat A di daftar teman. | Tidak ada cara mengunjungi tank A (DB-05 membuktikan datanya pun tidak bisa dibaca). | [ ] |

---

## T. Single Timer vs Duo Timer

Mulai dengan A dan B dalam satu room live (B mengunjungi A, A online).

| ID | Langkah | Hasil yang diharapkan | Lulus |
|---|---|---|---|
| T-01 | Lihat toggle **Single Timer / Duo Timer** di bar peserta, di B. | Di B toggle tidak bisa diubah dan ada teks **"Only A (the host) can change the room modes."** | [ ] |
| T-02 | Mode **Single Timer** (default): A start 25 menit, B tidak start. | Timer A berjalan sendiri; timer B tetap idle. Lalu Reset timer A. | [ ] |
| T-03 | A pilih **Duo Timer**. | Kedua widget menampilkan **"Duo Timer · synced with …"**; tombol menjadi **"Start Duo Focus"**. | [ ] |
| T-04 | **B** pilih preset **15**, lalu klik **Start Duo Focus**. | Timer A dan B mulai bersamaan dengan sisa waktu yang sama (selisih ≤ 1–2 detik). | [ ] |
| T-05 | **A** klik Pause. Tunggu 10 detik. **B** klik Resume. | Keduanya pause bersamaan, lalu lanjut bersamaan; sisa waktu tetap sama di kedua layar. | [ ] |
| T-06 | Salah satu klik **Reset**. | Kedua timer kembali idle. | [ ] |
| T-07 | Start Duo 15 menit lagi dan biarkan selesai. | Keduanya selesai bersamaan. Toast di kedua akun diawali **"Duo session complete."** dan masing-masing dapat kredit penuh (gold +25 jika incubator kosong, atau −15m di incubator). | [ ] |
| T-08 | Start Duo 15 menit. Di menit ~5, **B me-refresh halaman** lalu kembali mengunjungi A. | Timer B kembali sinkron dengan A. **Tidak** ada notice "replaced the timer" / "joined late". Saat selesai: keduanya tetap dapat toast **"Duo session complete."** | [ ] |
| T-09 | Mode Single: B menjalankan timer sendiri. Lalu A ganti ke Duo dan start. | B mendapat notice **"The Duo Timer started and replaced the timer you were running."**; timer B ikut timer Duo. | [ ] |
| T-10 | (Opsional, akun D) A & B start Duo. Setelah 3 menit, D mengunjungi A. | D mendapat notice **"You joined a Duo Timer that was already running…"**. Timer D berakhir bersama A & B, tetapi D **tidak** mendapat kredit Duo. Server menghitung waktu fokus D sejak D bergabung, jadi saat timer bersama selesai D belum memenuhi waktu fokus penuh dan mendapat pesan bahwa sesinya belum cukup lama. A & B tetap dapat "Duo session complete." | [ ] |
| T-11 | Duo sedang berjalan, B klik **Return to My Tank**. | Timer B tetap berjalan (tidak hilang), hanya tidak tersinkron lagi. | [ ] |

---

## M. Musik room & headset (mode Host Only)

Warna headset: **biru** = mendengarkan musik room (host / listen along), **merah** = musik
YouTube sendiri, **tanpa headset** = tidak mendengar YouTube (OST default, pause, atau mute).

| ID | Langkah | Hasil yang diharapkan | Lulus |
|---|---|---|---|
| M-01 | A memutar **OST default** (bukan YouTube). | Avatar A **tanpa headset** (di kedua layar). | [ ] |
| M-02 | A memutar lagu YouTube. | Avatar A memakai **headset biru** di layar A dan B. Legend bar: titik biru "Room music", titik merah "Own music". | [ ] |
| M-03 | A pause / mute (volume 0). | Headset A hilang; play lagi → headset biru muncul lagi. | [ ] |
| M-04 | B memutar lagu YouTube **miliknya sendiri**. | Avatar B memakai **headset merah** (terlihat juga di layar A). | [ ] |
| M-05 | B klik avatar **A** (Host). | Popover muncul: judul lagu A dan tombol **"Listen Along with A"**. Esc atau klik di luar menutup popover. | [ ] |
| M-06 | B klik **Listen Along with A**. | Musik B berganti ke lagu A pada posisi yang hampir sama (selisih ≤ ~3 detik). Headset B jadi **biru**. Music bar B: **"Listening along with A · Leave"**. | [ ] |
| M-07 | A ganti lagu, lalu seek ke tengah lagu. | B ikut ganti lagu dalam ~1–2 detik dan ikut posisi seek. | [ ] |
| M-08 | A pause, lalu play lagi. | B ikut pause dan ikut play. | [ ] |
| M-09 | B klik **Leave** di music bar (atau "Stop Listening Along" di popover). | Musik B **kembali ke lagu B sebelumnya**. Headset B jadi merah (atau hilang jika sebelumnya tidak memutar YouTube). | [ ] |
| M-10 | B Listen Along lagi, lalu memilih lagu sendiri dari search / playlist. | B otomatis keluar dari listen along; headset **merah**; lagu A tidak dipaksakan kembali. | [ ] |
| M-11 | A berhenti memutar YouTube (ganti ke OST). Buka popover di B. | Tombol "Listen Along with A" **nonaktif**. | [ ] |
| M-12 | Avatar foto ikan (fish PFP) dan avatar custom. | Headset tampil benar di kedua jenis avatar. | [ ] |

---

## J. Joint Playlist

| ID | Langkah | Hasil yang diharapkan | Lulus |
|---|---|---|---|
| J-01 | A sedang memutar lagu YouTube, lalu pilih **Joint Playlist**. | Lagu A saat ini menjadi item pertama **Joint Room Queue** (lihat popover host), tanpa lagu restart. | [ ] |
| J-02 | B cari lagu di YouTube search, klik tombol **"Add to the Joint Room Queue"** (ikon daftar +). | Lagu muncul di queue di kedua layar, dengan nama B sebagai penambah. | [ ] |
| J-03 | B tempel link video di form tambah link di popover. | Lagu masuk queue. Judul "YouTube video" berganti ke judul asli setelah diputar. | [ ] |
| J-04 | B tempel link **playlist**. | Ditolak: **"The room queue takes single videos, not whole playlists."** | [ ] |
| J-05 | **B** klik **Skip**. | Player A pindah ke lagu berikutnya; B (jika Listen Along) ikut. | [ ] |
| J-06 | A dan B klik Skip hampir bersamaan (selisih ~1 detik) saat B Listen Along. | Pada akhirnya B memutar **lagu yang sama dengan A** (tidak tertinggal di lagu lama). | [ ] |
| J-07 | A tidak memutar apa pun (OST), lalu B menambah lagu. | Player A mulai memutar Joint Room Queue. | [ ] |
| J-08 | A kembali ke **Host Only**. | Tombol tambah ke queue / form link tidak bisa dipakai lagi oleh B. | [ ] |

---

## H. Kondisi penetasan dengan teman (opsional)

Hasil gacha bersifat acak, jadi yang diuji adalah **flag**-nya. Buka Dev Tools panel (akun
dev tester): baris **"Friend in tank · Synced · Duo egg"**.

| ID | Langkah | Hasil yang diharapkan | Lulus |
|---|---|---|---|
| H-01 | B sedang mengunjungi tank A (room live). Lihat Dev Tools di A. | **Friend in tank: Yes**. Saat sendiri: No. | [ ] |
| H-02 | A memutar YouTube, B Listen Along. | **Synced: Yes** di A. | [ ] |
| H-03 | Telur A diselesaikan oleh sesi Duo terverifikasi (T-07). | **Duo egg: Yes**. Telur legendary yang selesai dengan Duo bisa menetaskan Covenant Dragon; friend-in-tank → Buddy Loach; synced → Harmony Ray (semua tetap peluang, dicek ulang server). | [ ] |

---

## E. Cleanup, edge case & tampilan

| ID | Langkah | Hasil yang diharapkan | Lulus |
|---|---|---|---|
| E-01 | B Listen Along, lalu klik **Return to My Tank**. | Lagu A berhenti di B, musik B sebelumnya kembali. Di A, B hilang dari bar. | [ ] |
| E-02 | B klik **Listen Along**, lalu dalam < 1 detik klik **Return to My Tank**. | Lagu A **tidak** ikut terputar di tank B; musik B sendiri kembali. | [ ] |
| E-03 | B **Sign out** saat sedang mengunjungi A. | Tidak ada error; musik berhenti; di A, B hilang dari bar. | [ ] |
| E-04 | B menutup tab browser. | Di A, B hilang dari bar dalam beberapa detik. | [ ] |
| E-05 | DevTools (F12) → Network → **Offline** di B selama 10 detik, lalu Online lagi. | B menampilkan pesan reconnect, lalu kembali **Online — Live Co-op**. | [ ] |
| E-06 | Mode HP: F12 → device toolbar → 375×667, sambil mengunjungi A (room live). | Banner, bar peserta, dan Pomodoro widget bisa di-scroll; tombol Start tidak tertutup music bar. | [ ] |
| E-07 | Navigasi keyboard: Tab ke avatar host → Enter. | Popover terbuka dan fokus pindah ke popover; Esc menutup dan fokus kembali ke avatar. | [ ] |
| E-08 | Periksa seluruh UI room. | Tidak ada emoji/bintang dekoratif; teks sesuai: "Visiting {nama}'s Tank", "Return to My Tank", "Offline — Read-Only View", "Listen Along with {Host}". | [ ] |

---

## Catatan hasil

| ID gagal | Apa yang terjadi | Browser / akun | Screenshot / log |
|---|---|---|---|
| | | | |
