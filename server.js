import express from 'express';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Konfigurasi koneksi database MySQL
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '121212',
  database: process.env.DB_NAME || 'sipangan_db',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
};

let pool;
try {
  pool = mysql.createPool(dbConfig);
  console.log('MySQL Pool initialized successfully.');
} catch (error) {
  console.error('Error initializing MySQL Pool:', error);
}

// Endpoint untuk mendapatkan daftar komoditas
app.get('/api/commodities', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, name, unit FROM commodities ORDER BY name ASC');
    res.json({ status: 'success', data: rows });
  } catch (error) {
    console.error('Error fetching commodities:', error);
    // Fallback data edukasi jika DB tidak tersedia
    res.json({
      status: 'fallback',
      message: 'Menggunakan data simulasi (Database error)',
      data: [
        { id: 'sim-1', name: 'Beras Premium', unit: 'kg' },
        { id: 'sim-2', name: 'Cabai Merah Keriting', unit: 'kg' },
        { id: 'sim-3', name: 'Bawang Merah', unit: 'kg' },
        { id: 'sim-4', name: 'Daging Ayam Ras', unit: 'kg' },
        { id: 'sim-5', name: 'Telur Ayam Ras', unit: 'kg' }
      ]
    });
  }
});

// Endpoint untuk mendapatkan daftar wilayah
app.get('/api/regions', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, name FROM regions ORDER BY name ASC');
    res.json({ status: 'success', data: rows });
  } catch (error) {
    console.error('Error fetching regions:', error);
    res.json({
      status: 'fallback',
      message: 'Menggunakan data simulasi',
      data: [
        { id: 'reg-1', name: 'DKI Jakarta' },
        { id: 'reg-2', name: 'Jawa Barat' },
        { id: 'reg-3', name: 'Jawa Tengah' },
        { id: 'reg-4', name: 'Jawa Timur' }
      ]
    });
  }
});

// Endpoint untuk mendapatkan time-series harga pangan berdasarkan komoditas dan wilayah
app.get('/api/prices', async (req, res) => {
  const { commodity_id, region_id } = req.query;

  if (!commodity_id || !region_id) {
    return res.status(400).json({ status: 'error', message: 'commodity_id dan region_id dibutuhkan' });
  }

  try {
    if (commodity_id.startsWith('sim-')) {
      return res.json({
        status: 'success',
        isSimulation: true,
        data: generateSimulationPrices(commodity_id)
      });
    }

    const query = `
      SELECT p.price, p.date, c.name AS commodity_name, c.unit, r.name AS region_name
      FROM prices p
      JOIN commodities c ON p.commodity_id = c.id
      JOIN regions r ON p.region_id = r.id
      WHERE p.commodity_id = ? AND p.region_id = ?
      ORDER BY p.date ASC
    `;
    const [rows] = await pool.query(query, [commodity_id, region_id]);

    if (rows.length < 10) {
      // Jika data dari DB terlalu sedikit untuk time series forecasting, sediakan simulasi tambahan
      console.log(`Data DB kurang dari 10 baris untuk ${commodity_id}-${region_id}, membuat data simulasi historis.`);
      return res.json({
        status: 'success',
        note: 'Data riwayat di database kurang, ditambahkan data simulasi untuk keperluan latihan AI',
        data: generateSimulationPrices(commodity_id, rows[0]?.commodity_name || 'Beras Premium', rows)
      });
    }

    res.json({
      status: 'success',
      data: rows.map(r => ({
        date: r.date,
        price: parseFloat(r.price),
        commodity_name: r.commodity_name,
        unit: r.unit,
        region_name: r.region_name
      }))
    });
  } catch (error) {
    console.error('Error fetching prices:', error);
    res.json({
      status: 'fallback',
      data: generateSimulationPrices(commodity_id)
    });
  }
});

// Generator data time series realistis untuk simulasi/edukasi
function generateSimulationPrices(commodityId, name = 'Komoditas Pangan', existingRows = []) {
  const prices = [];
  const now = new Date();
  
  // Base price
  let basePrice = 14000;
  if (commodityId.includes('2') || name.toLowerCase().includes('cabai')) basePrice = 45000;
  if (commodityId.includes('3') || name.toLowerCase().includes('bawang')) basePrice = 35000;
  if (commodityId.includes('4') || name.toLowerCase().includes('daging')) basePrice = 40000;
  if (commodityId.includes('5') || name.toLowerCase().includes('telur')) basePrice = 28000;

  // Jika ada existing data dari DB, jadikan anchor
  if (existingRows.length > 0) {
    basePrice = parseFloat(existingRows[existingRows.length - 1].price);
  }

  // Buat 120 hari data ke belakang
  let currentVal = basePrice * 0.85; // Mulai dari harga lebih rendah 120 hari lalu
  for (let i = 120; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const dateStr = d.toISOString().split('T')[0];

    // Cek apakah tanggal ini ada di existingRows
    const found = existingRows.find(r => (r.date instanceof Date ? r.date.toISOString().split('T')[0] : r.date.split('T')[0]) === dateStr);
    if (found) {
      currentVal = parseFloat(found.price);
      prices.push({
        date: dateStr,
        price: currentVal,
        commodity_name: found.commodity_name,
        unit: found.unit || 'kg',
        region_name: found.region_name || 'Wilayah Terpilih'
      });
    } else {
      // Random walk with slight upward trend & seasonal sine wave
      const noise = (Math.random() - 0.48) * (basePrice * 0.03); // volatility
      const seasonality = Math.sin(i / 10) * (basePrice * 0.02);
      currentVal = Math.max(basePrice * 0.5, currentVal + noise + seasonality);
      
      prices.push({
        date: dateStr,
        price: Math.round(currentVal / 100) * 100, // Pembulatan ke ratusan terdekat
        commodity_name: name,
        unit: 'kg',
        region_name: 'Wilayah Terpilih (Simulasi Historis)'
      });
    }
  }

  return prices;
}

// Fallback untuk SPA (Single Page Application): Selalu kembalikan index.html untuk rute non-API
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`🚀 EduAI Food Forecasting Server running on port ${PORT}`);
  console.log(`👉 Akses web aplikasi: http://localhost:${PORT}`);
  console.log(`====================================================`);
});
