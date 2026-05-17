# 🌾 EduAI: Peramalan Harga Pangan berbasis TensorFlow.js & Database MySQL

Selamat datang di proyek pembelajaran interaktif **Peramalan Harga Pangan dengan TensorFlow.js**! Proyek ini dirancang khusus untuk mempelajari bagaimana mengintegrasikan data historis dari database relasional (MySQL) ke dalam model Jaringan Saraf Tiruan (Neural Network) yang berjalan sepenuhnya di dalam peramban (browser) menggunakan `@tensorflow/tfjs`.

---

## 🎯 Tujuan Pembelajaran
Melalui proyek ini, Anda akan mempelajari konsep-konsep kunci dalam kecerdasan buatan dan pengembangan perangkat lunak:
1. **Koneksi Database & API Backend**: Mengambil deret waktu (time-series) harga komoditas pangan dari tabel MySQL (`sipangan_db`) menggunakan Node.js & Express.
2. **Prapemrosesan Deret Waktu (Time-Series Preprocessing)**:
   - **MinMax Normalization**: Mengubah rentang harga asli (misal Rp 15.000) menjadi skala `0.0` hingga `1.0` yang sangat dioptimalkan untuk aktivasi neural network.
   - **Sliding Window Method**: Membentuk pasangan data masukan `X` (misal 14 hari ke belakang) dan target `Y` (1 hari ke depan) untuk melatih model mengenali tren masa lalu.
3. **Membangun Arsitektur Neural Network**: Memanfaatkan `tf.sequential()` dengan lapisan `Dense` (Fully Connected) dan aktivasi `ReLU` serta optimasi bobot menggunakan **Adam Optimizer**.
4. **Visualisasi Pelatihan Real-Time (Live Feedback)**: Menampilkan penurunan grafik *Loss* (Mean Squared Error) secara langsung (epoch demi epoch) melalui antarmuka WebGL/GPU browser.
5. **Peramalan Iteratif (Multi-Step Forecasting)**: Menggunakan keluaran prediksi hari pertama sebagai masukan kembali untuk memprediksi hari kedua, ketiga, hingga 14 hari ke depan!

---

## 📁 Struktur Direktori Proyek

```text
d:\DATA LABIB\tensorflow\
 ├── .env                 # Konfigurasi koneksi MySQL (host, user, pass, db_name)
 ├── package.json         # Dependensi proyek (express, mysql2, dotenv, cors)
 ├── server.js            # Express API Server penghubung Database & penyedia fallback
 ├── README.md            # Dokumentasi & Panduan Edukasi
 └── public/              # Berkas Aplikasi Frontend (Client-Side AI)
      ├── index.html      # Tampilan Premium UI (Tailwind CSS, Glassmorphism, Dark Theme)
      ├── app.js          # Kontrol interaksi UI, Grafik Chart.js, & Ekspor CSV
      └── tfjs-model.js   # Inti Kode AI: Kelas FoodPriceModel (Normalisasi, Windowing, Train, Predict)
```

---

## ⚙️ Cara Menjalankan Aplikasi

1. **Pastikan MySQL Server Aktif**:
   Pastikan layanan database MySQL Anda berjalan (misalnya XAMPP, Laragon, atau MySQL service) dan memiliki database `sipangan_db`. Jika database kosong atau tidak dapat diakses, server secara cerdas menyediakan **Data Simulasi Historis Realistis** agar proses belajar AI tidak pernah terganggu!
2. **Instalasi Dependensi**:
   Buka terminal di dalam direktori proyek ini dan jalankan:
   ```bash
   npm install
   ```
3. **Jalankan Server Lokal**:
   ```bash
   npm start
   ```
   Atau
   ```bash
   npm run dev
   ```
4. **Akses Aplikasi di Browser**:
   Buka peramban favorit Anda (Chrome/Firefox/Edge) dan akses alamat:
   **`http://localhost:3001`**

---

## 🧠 Eksplorasi Kode: Alur Kerja TensorFlow.js

### 1. Prapemrosesan & Normalisasi (`tfjs-model.js`)
Neural network sensitif terhadap besaran angka. Angka puluhan ribu (seperti harga daging atau cabai) dapat menyebabkan gradien meledak (*exploding gradient*). Oleh karena itu, kita mengubah harga menjadi rentang `[0..1]`:
```javascript
const normalizedPrices = prices.map(p => (p - minVal) / (maxVal - minVal || 1));
```
Setelah dinormalisasi, kita menggunakan metode *sliding window* dengan ukuran `windowSize` (misal 14 hari) untuk memotong array menjadi matriks masukan 2D.

### 2. Arsitektur Jaringan (`tf.sequential`)
```javascript
this.model = tf.sequential();
this.model.add(tf.layers.dense({ units: 32, activation: 'relu', inputShape: [14] }));
this.model.add(tf.layers.dense({ units: 16, activation: 'relu' }));
this.model.add(tf.layers.dense({ units: 1, activation: 'linear' })); // Output 1 harga
```
Kita menyusun beberapa lapisan *Dense*. *ReLU* (Rectified Linear Unit) memungkinkan jaringan menangkap hubungan non-linear pada fluktuasi harga pasar.

### 3. Pelatihan dengan Callback Asinkron (`model.fit`)
Melatih jaringan saraf di dalam browser tidak boleh membuat halaman *freeze*. Dengan memanfaatkan `callbacks.onEpochEnd` dan `tf.nextFrame()`, kita dapat merender bilah kemajuan dan grafik *loss* di setiap putaran epoch:
```javascript
await this.model.fit(xs, ys, {
  epochs: 50,
  callbacks: {
    onEpochEnd: async (epoch, logs) => {
      updateProgress(epoch, logs.loss);
      await tf.nextFrame(); // Memberi waktu browser merender UI
    }
  }
});
```

### 4. Denormalisasi Hasil Prediksi
Setelah mendapatkan angka peramalan dalam bentuk desimal `[0..1]`, kita kembalikan ke nominal mata uang asli (Rupiah):
```javascript
denormalize(val) {
  return (val * (maxVal - minVal)) + minVal;
}
```

---

## 🚀 Fitur Interaktif di Aplikasi
- **Pilih Sumber Database**: Langsung mengambil daftar komoditas dan wilayah dari database MySQL.
- **Tuning Hyperparameter**: Geser slider untuk mencoba berbagai variasi *Window Size*, *Epochs*, *Learning Rate*, dan *Jumlah Neuron*. Lihat bagaimana perubahan parameter memengaruhi akurasi dan kecepatan konvergensi!
- **Visualisasi Grafik Interaktif**: Dilengkapi dengan Chart.js yang membandingkan kurva harga asli dengan kurva hasil peramalan.
- **Ekspor Laporan CSV**: Unduh hasil peramalan 14 hari ke depan dalam format berkas CSV siap pakai untuk diolah di Excel.

Selamat mengeksplorasi dan bereksperimen dengan kecerdasan buatan! 🚀
