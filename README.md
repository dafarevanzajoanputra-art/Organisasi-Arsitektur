# Hopper Lab — H100 / H200 Interactive

Simulator edukatif interaktif berbahasa Indonesia untuk melihat bagaimana **NVIDIA H100 SXM** dan **H200 SXM** menerima, menyimpan, dan memindahkan data saat menjalankan model AI.

Bukan benchmark fisik dan bukan pengukuran hardware. Semua angka adalah estimasi yang diturunkan dari spesifikasi publik dan asumsi yang ditulis di dalam kode.

## Fitur

- **Simulator** — pilih H100/H200, atur ukuran model, presisi, batch, konteks, token output, dan efisiensi. Jalankan satu siklus inferensi dan lihat aliran data pada diagram die: HBM → L2 → SM → output. Fase load, prefill, dan decode punya pola partikel yang berbeda.
- **Memori** — breakdown VRAM (bobot, KV cache, aktivasi, overhead), kapasitas HBM, kurva kebutuhan VRAM terhadap panjang konteks, matriks model × presisi, dan rekomendasi kuantisasi.
- **Transfer** — balapan animasi HBM → SM, host RAM → VRAM, dan GPU → GPU lewat NVLink. Dilengkapi hasil per jalur, kurva batch scaling, dan biaya transfer per token.
- **Alur Data** — simulasi satu siklus dari RAM, CPU, PCIe, HBM, L2, SM, Tensor Core, lalu kembali ke CPU. Waktu tiap tahap ikut skenario aktif.
- **Bandingkan** — rasio bandwidth, kapasitas, compute, dan hasil skenario aktif; tabel spesifikasi referensi; panduan memilih GPU.

Semua parameter dibagi antar-tab. Tab dapat di-deep-link lewat hash: `#flow`, `#simulator`, `#memory`, `#transfer`, `#compare`.

## Menjalankan

Butuh Node.js LTS (18+).

```bash
npm install
npm run dev
```

Buka alamat yang ditampilkan Vite, biasanya `http://localhost:5173`.

Build produksi:

```bash
npm run build
npm run preview
```

## Model perhitungan

- Bobot model = jumlah parameter × byte per parameter (FP16/FP8 = 2/1 B, INT8 = 1 B, INT4 = 0,5 B).
- KV cache memakai heuristik kasar `0,0185 MB/token/miliar parameter`, dikalikan panjang konteks dan batch. Nilai nyata bergantung arsitektur (`2 × layer × kv_head × head_dim × byte`); model dengan GQA jauh lebih kecil.
- Compute memakai angka **dense**. INT8 = 1.979 TOPS (3.958 adalah angka dengan sparsity). INT4 dihitung sebagai weight-only: hemat memori, tetapi komputasi tetap di FP16 karena Hopper tidak punya Tensor Core INT4.
- Prefill dianggap **compute-bound**; decode dianggap **memory-bound**. Throughput adalah nilai minimum dari batas compute dan batas bandwidth.
- Waktu transfer = payload ÷ bandwidth efektif. Efisiensi HBM default 80%; NVLink 900 GB/s dihitung bidirectional (≈450 GB/s per arah).
- Durasi animasi sengaja dinormalisasi (load 1,8 dtk; prefill 1,5 dtk; decode 3,2 dtk) agar tiap fase terlihat. Waktu sebenarnya ada di panel telemetri.
- Spesifikasi mengacu pada varian **SXM**: H100 80 GB HBM3 3,35 TB/s; H200 141 GB HBM3e 4,8 TB/s. Compute dense FP16 keduanya 989 TFLOPS.

Angka tidak boleh dikutip sebagai hasil performa aktual. Untuk publikasi akademik, verifikasi ulang ke lembar spesifikasi NVIDIA.

## Arsitektur & optimasi

- React 18 + Vite. Runtime hanya React, ReactDOM, dan `lucide-react`; tidak ada library chart atau animasi.
- Visualisasi utama memakai satu `<canvas>` per panggung. Lapisan statis (die, HBM, jalur bus, rel) digambar sekali ke offscreen canvas, lalu setiap frame hanya menyalin lapisan itu dan menggambar partikel.
- Partikel memakai sprite glow yang sudah dipra-render; tidak ada gradient atau alokasi baru per partikel per frame.
- Device pixel ratio dibatasi 2. Partikel adaptif: lebih sedikit di layar sempit dan saat `prefers-reduced-motion`.
- Animasi berhenti saat tab tersembunyi atau kanvas keluar viewport (`IntersectionObserver`), dan kembali jalan saat terlihat.
- Komponen berat di-memo dan perhitungan model di-cache. Tidak ada `StrictMode` ganda untuk efek canvas.
- CSS dipecah per area (`base`, `simulator`, `views`, `responsive`) dan memakai variabel warna agar tema konsisten.

## Struktur

```
src/
  App.jsx                 state global, routing hash, wiring tab
  components/             DieStage, TransferRace, view, dan UI kecil
  data/gpus.js            spesifikasi, preset model, presisi, jalur transfer
  lib/simulate.js         analisis VRAM, throughput, kurva, saran presisi
  lib/format.js           formatter angka
  styles/                 CSS per area
```

## Referensi

- NVIDIA H100: https://www.nvidia.com/en-us/data-center/h100/
- NVIDIA H200: https://www.nvidia.com/en-us/data-center/h200/
