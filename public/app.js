/**
 * ============================================================================
 * Aplikasi Frontend Peramalan Harga Pangan berbasis TensorFlow.js (EduAI Premium)
 * ============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  const aiModel = new FoodPriceModel();
  
  let currentHistoricalPrices = [];
  let currentPredictedPrices = [];
  let mainChartInstance = null;
  let lossChartInstance = null;
  let cutoffDateStr = '';

  const selectCommodity = document.getElementById('select-commodity');
  const selectRegion = document.getElementById('select-region');
  const selectHistoryLimit = document.getElementById('select-history-limit');
  const btnLoadData = document.getElementById('btn-load-data');
  const btnTrainModel = document.getElementById('btn-train-model');
  const btnExportCsv = document.getElementById('btn-export-csv');

  const dataStatsCard = document.getElementById('data-stats');
  const statCount = document.getElementById('stat-count');
  const statRange = document.getElementById('stat-range');
  const statAvg = document.getElementById('stat-avg');
  const statLast = document.getElementById('stat-last');

  const paramHorizon = document.getElementById('param-horizon');
  const paramWindow = document.getElementById('param-window');
  const paramEpochs = document.getElementById('param-epochs');
  const paramLr = document.getElementById('param-lr');
  const paramUnits = document.getElementById('param-units');

  const valWindow = document.getElementById('val-window');
  const valEpochs = document.getElementById('val-epochs');

  const trainingPanel = document.getElementById('training-panel');
  const trainStatusMsg = document.getElementById('train-status-msg');
  const trainLossVal = document.getElementById('train-loss-val');
  const trainEpochText = document.getElementById('train-epoch-text');
  const trainProgressPct = document.getElementById('train-progress-pct');
  const trainProgressBar = document.getElementById('train-progress-bar');

  const chartEmptyState = document.getElementById('chart-empty-state');
  const forecastTableCard = document.getElementById('forecast-table-card');
  const tableForecastBody = document.getElementById('table-forecast-body');
  const tableHorizonSubtitle = document.getElementById('table-horizon-subtitle');
  const chartSubtitle = document.getElementById('chart-subtitle');

  const alertInsightCard = document.getElementById('alert-insight-card');
  const alertIcon = document.getElementById('alert-icon');
  const alertTitle = document.getElementById('alert-title');
  const alertBadge = document.getElementById('alert-badge');
  const alertDesc = document.getElementById('alert-desc');

  paramWindow.addEventListener('input', (e) => valWindow.textContent = `${e.target.value} hari`);
  paramEpochs.addEventListener('input', (e) => valEpochs.textContent = e.target.value);

  selectHistoryLimit.addEventListener('change', () => {
    if (currentHistoricalPrices.length > 0) {
      renderMainChart(currentHistoricalPrices, currentPredictedPrices);
    }
  });

  initCharts();
  loadInitialMetadata();

  async function loadInitialMetadata() {
    try {
      const [commRes, regRes] = await Promise.all([
        fetch('/api/commodities').then(r => r.json()),
        fetch('/api/regions').then(r => r.json())
      ]);

      if (commRes.data && commRes.data.length > 0) {
        selectCommodity.innerHTML = commRes.data.map((c, i) => 
          `<option value="${c.id}" ${i === 0 ? 'selected' : ''}>${c.name} (${c.unit})</option>`
        ).join('');
      } else {
        selectCommodity.innerHTML = `<option value="">Gagal memuat komoditas</option>`;
      }

      if (regRes.data && regRes.data.length > 0) {
        selectRegion.innerHTML = regRes.data.map((r, i) => 
          `<option value="${r.id}" ${r.name.toLowerCase().includes('jakarta') || i === 0 ? 'selected' : ''}>${r.name}</option>`
        ).join('');
      } else {
        selectRegion.innerHTML = `<option value="">Gagal memuat wilayah</option>`;
      }

      btnLoadData.disabled = false;
    } catch (error) {
      console.error('Gagal mengambil metadata awal:', error);
      alert('Terjadi kesalahan saat memuat data dari server. Pastikan database aktif.');
    }
  }

  btnLoadData.addEventListener('click', async () => {
    const commodityId = selectCommodity.value;
    const regionId = selectRegion.value;

    if (!commodityId || !regionId) {
      alert('Silakan pilih komoditas dan wilayah terlebih dahulu.');
      return;
    }

    btnLoadData.innerHTML = `<i class="fa-solid fa-spinner animate-spin"></i> Memuat Data DB...`;
    btnLoadData.disabled = true;

    try {
      const response = await fetch(`/api/prices?commodity_id=${encodeURIComponent(commodityId)}&region_id=${encodeURIComponent(regionId)}`);
      const result = await response.json();

      if (result.status === 'success' || result.status === 'fallback') {
        currentHistoricalPrices = result.data;
        currentPredictedPrices = [];
        cutoffDateStr = formatDate(currentHistoricalPrices[currentHistoricalPrices.length - 1].date);

        updateStatsPanel(currentHistoricalPrices);
        chartSubtitle.textContent = `${selectCommodity.options[selectCommodity.selectedIndex].text} • ${selectRegion.options[selectRegion.selectedIndex].text}`;
        chartEmptyState.style.opacity = '0';
        setTimeout(() => chartEmptyState.style.display = 'none', 300);
        
        renderMainChart(currentHistoricalPrices, []);

        btnTrainModel.disabled = false;
        btnTrainModel.classList.remove('opacity-50', 'cursor-not-allowed');

        forecastTableCard.classList.add('hidden');
        alertInsightCard.classList.add('hidden');
      } else {
        alert(result.message || 'Gagal mengambil riwayat harga.');
      }
    } catch (err) {
      console.error('Error memuat harga:', err);
      alert('Terjadi kesalahan koneksi saat memuat riwayat harga.');
    } finally {
      btnLoadData.innerHTML = `<i class="fa-solid fa-cloud-arrow-down"></i> Muat Data Historis`;
      btnLoadData.disabled = false;
    }
  });

  btnTrainModel.addEventListener('click', async () => {
    if (currentHistoricalPrices.length < 15) {
      alert('Jumlah data historis terlalu sedikit (minimal 15 hari) untuk dilatih dengan AI.');
      return;
    }

    const horizonDays = parseInt(paramHorizon.value, 10);
    const windowSize = parseInt(paramWindow.value, 10);
    const epochs = parseInt(paramEpochs.value, 10);
    const learningRate = parseFloat(paramLr.value);
    const hiddenUnits = parseInt(paramUnits.value, 10);

    if (windowSize >= currentHistoricalPrices.length) {
      alert(`Window size (${windowSize}) tidak boleh melebihi total sampel riwayat (${currentHistoricalPrices.length}).`);
      return;
    }

    btnTrainModel.disabled = true;
    btnTrainModel.innerHTML = `<i class="fa-solid fa-circle-notch animate-spin"></i> Sedang Melatih Neural Network...`;
    btnLoadData.disabled = true;

    trainingPanel.classList.remove('hidden');
    trainStatusMsg.textContent = `Mempersiapkan data & inisialisasi tensor...`;
    trainProgressBar.style.width = '0%';
    
    if (lossChartInstance) {
      lossChartInstance.data.labels = [];
      lossChartInstance.data.datasets[0].data = [];
      lossChartInstance.update();
    }

    try {
      const { xs, ys, normalizedPrices } = aiModel.preprocessData(currentHistoricalPrices, windowSize);

      trainStatusMsg.textContent = `Membangun arsitektur Sequential (Dense: ${hiddenUnits} units, LR: ${learningRate})...`;
      aiModel.buildModel(windowSize, learningRate, hiddenUnits);

      trainStatusMsg.textContent = `Sedang mengoptimasi bobot model... (Epochs 1 / ${epochs})`;
      await aiModel.trainModel(xs, ys, epochs, (currentEpoch, totalEpochs, currentLoss) => {
        const pct = Math.round((currentEpoch / totalEpochs) * 100);
        trainProgressBar.style.width = `${pct}%`;
        trainProgressPct.textContent = `${pct}%`;
        trainEpochText.textContent = `Epoch ${currentEpoch} / ${totalEpochs}`;
        trainLossVal.textContent = parseFloat(currentLoss).toFixed(5);
        trainStatusMsg.textContent = `Melatih Jaringan Saraf... Loss: ${parseFloat(currentLoss).toFixed(4)}`;

        lossChartInstance.data.labels.push(`E${currentEpoch}`);
        lossChartInstance.data.datasets[0].data.push(currentLoss);
        lossChartInstance.update('none');
      });

      trainStatusMsg.textContent = `Pelatihan selesai! Menjalankan peramalan ${horizonDays} hari ke depan...`;

      const predictedResults = aiModel.predictFuture(normalizedPrices, horizonDays);
      const lastItemDate = new Date(currentHistoricalPrices[currentHistoricalPrices.length - 1].date);
      
      currentPredictedPrices = predictedResults.map((pred, idx) => {
        const nextDate = new Date(lastItemDate);
        nextDate.setDate(lastItemDate.getDate() + (idx + 1));
        return {
          date: nextDate.toISOString().split('T')[0],
          price: pred.price,
          lowerBound: pred.lowerBound,
          upperBound: pred.upperBound
        };
      });

      tableHorizonSubtitle.textContent = `Estimasi harga harian lengkap dengan rentang batas keyakinan (Confidence Interval) selama ${horizonDays} hari.`;

      renderMainChart(currentHistoricalPrices, currentPredictedPrices);
      renderForecastTable(currentPredictedPrices, currentHistoricalPrices[currentHistoricalPrices.length - 1].price);
      renderActionableInsight(currentHistoricalPrices, currentPredictedPrices);

      trainStatusMsg.textContent = `Proses peramalan ${horizonDays} hari berhasil diselesaikan!`;
      forecastTableCard.classList.remove('hidden');

    } catch (error) {
      console.error('Kesalahan saat melatih model AI:', error);
      alert(`Gagal melatih model: ${error.message}`);
      trainStatusMsg.textContent = `Pelatihan terhenti karena error.`;
    } finally {
      btnTrainModel.disabled = false;
      btnTrainModel.innerHTML = `<i class="fa-solid fa-gears"></i> Latih AI & Prediksi Sekarang`;
      btnLoadData.disabled = false;
    }
  });

  btnExportCsv.addEventListener('click', () => {
    if (!currentPredictedPrices || currentPredictedPrices.length === 0) {
      alert('Belum ada hasil prediksi yang tersedia.');
      return;
    }

    const commName = selectCommodity.options[selectCommodity.selectedIndex].text.split(' (')[0];
    const regName = selectRegion.options[selectRegion.selectedIndex].text;
    
    let csvContent = "data:text/csv;charset=utf-8,Tanggal,Prediksi_Harga (Rp),Batas_Bawah (Rp),Batas_Atas (Rp)\n";
    currentPredictedPrices.forEach(row => {
      csvContent += `${row.date},${row.price},${row.lowerBound},${row.upperBound}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Prediksi_TFJS_${commName.replace(/\s+/g, '_')}_${regName.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });

  function updateStatsPanel(data) {
    dataStatsCard.classList.remove('hidden');
    statCount.textContent = `${data.length} baris riwayat`;

    if (data.length > 0) {
      const allPrices = data.map(d => parseFloat(d.price));
      const minP = Math.min(...allPrices);
      const maxP = Math.max(...allPrices);
      const avgP = Math.round(allPrices.reduce((a, b) => a + b, 0) / allPrices.length);

      statRange.textContent = `Rp ${minP.toLocaleString('id-ID')} - Rp ${maxP.toLocaleString('id-ID')}`;
      statAvg.textContent = `Rp ${avgP.toLocaleString('id-ID')}`;
      statLast.textContent = formatDate(data[data.length - 1].date);
    } else {
      statRange.textContent = 'Rp 0 - Rp 0';
      statAvg.textContent = 'Rp 0';
      statLast.textContent = '-';
    }
  }

  function initCharts() {
    const ctxMain = document.getElementById('main-chart').getContext('2d');
    
    // Gradient untuk Riwayat (Cyan/Blue)
    const gradientHist = ctxMain.createLinearGradient(0, 0, 0, 400);
    gradientHist.addColorStop(0, 'rgba(59, 130, 246, 0.4)');
    gradientHist.addColorStop(1, 'rgba(59, 130, 246, 0.0)');

    // Gradient untuk Prediksi (Emerald/Lime)
    const gradientPred = ctxMain.createLinearGradient(0, 0, 0, 400);
    gradientPred.addColorStop(0, 'rgba(16, 185, 129, 0.5)');
    gradientPred.addColorStop(1, 'rgba(16, 185, 129, 0.0)');

    mainChartInstance = new Chart(ctxMain, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Riwayat Harga Database',
            data: [],
            borderColor: '#3b82f6',
            backgroundColor: gradientHist,
            borderWidth: 3,
            pointRadius: 1,
            pointHoverRadius: 6,
            pointBackgroundColor: '#3b82f6',
            fill: true,
            tension: 0.3
          },
          {
            label: 'Prediksi Masa Depan',
            data: [],
            borderColor: '#10b981',
            backgroundColor: gradientPred,
            borderWidth: 3.5,
            borderDash: [6, 4],
            pointRadius: 4,
            pointHoverRadius: 8,
            pointBackgroundColor: '#10b981',
            pointBorderColor: '#fff',
            pointBorderWidth: 2,
            fill: true,
            tension: 0.3
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
          duration: 1200,
          easing: 'easeInOutQuart'
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            mode: 'index',
            intersect: false,
            padding: window.innerWidth < 640 ? 8 : 12,
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            titleFont: { size: window.innerWidth < 640 ? 11 : 13, weight: 'bold' },
            bodyFont: { size: window.innerWidth < 640 ? 11 : 12 },
            borderColor: 'rgba(255, 255, 255, 0.15)',
            borderWidth: 1,
            callbacks: {
              label: (context) => `Rp ${parseFloat(context.raw).toLocaleString('id-ID')}`
            }
          },
          annotation: {
            annotations: {}
          }
        },
        scales: {
          x: {
            grid: { color: 'rgba(255, 255, 255, 0.05)' },
            ticks: { color: '#94a3b8', maxTicksLimit: window.innerWidth < 640 ? 6 : 14, font: { size: window.innerWidth < 640 ? 9 : 11, weight: '500' } }
          },
          y: {
            grid: { color: 'rgba(255, 255, 255, 0.05)' },
            ticks: {
              color: '#94a3b8',
              font: { size: window.innerWidth < 640 ? 9 : 11, weight: '500' },
              callback: (value) => `Rp ${value.toLocaleString('id-ID')}`
            }
          }
        }
      }
    });

    const ctxLoss = document.getElementById('loss-chart').getContext('2d');
    lossChartInstance = new Chart(ctxLoss, {
      type: 'line',
      data: {
        labels: [],
        datasets: [{
          label: 'MSE Loss',
          data: [],
          borderColor: '#f43f5e',
          backgroundColor: 'rgba(244, 63, 94, 0.1)',
          borderWidth: 2,
          pointRadius: 0,
          fill: true,
          tension: 0.2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { display: false },
          y: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#94a3b8', font: { size: 9 } } }
        }
      }
    });
  }

  function renderMainChart(historical, predicted) {
    if (!mainChartInstance || !historical || historical.length === 0) return;

    const limitVal = selectHistoryLimit.value;
    let displayHist = historical;
    if (limitVal !== 'all') {
      const count = parseInt(limitVal, 10);
      displayHist = historical.slice(-count);
    }

    const allDates = displayHist.map(h => formatDate(h.date));
    const histPrices = displayHist.map(h => parseFloat(h.price));
    const predPrices = new Array(displayHist.length).fill(null);

    let annotationsConfig = {};

    if (predicted && predicted.length > 0) {
      predicted.forEach(p => {
        allDates.push(formatDate(p.date));
        histPrices.push(null);
      });

      predPrices[displayHist.length - 1] = parseFloat(displayHist[displayHist.length - 1].price);

      predicted.forEach(p => {
        predPrices.push(parseFloat(p.price));
      });

      // Menambahkan garis batas (Cutoff Line) menggunakan Plugin Annotation
      const cutoffIndex = displayHist.length - 1;

      annotationsConfig = {
        cutoffLine: {
          type: 'line',
          scaleID: 'x',
          xScaleID: 'x',
          yScaleID: 'y',
          xMin: cutoffIndex,
          xMax: cutoffIndex,
          borderColor: '#f59e0b',
          borderWidth: 2.5,
          borderDash: [4, 4],
          label: {
            display: true,
            content: 'Mulai Prediksi AI',
            position: 'start',
            backgroundColor: '#f59e0b',
            color: '#000',
            font: { weight: 'bold', size: 11 },
            padding: { top: 4, bottom: 4, left: 8, right: 8 },
            borderRadius: 6
          }
        }
      };
    }

    mainChartInstance.data.labels = allDates;
    mainChartInstance.data.datasets[0].data = histPrices;
    mainChartInstance.data.datasets[1].data = predPrices;
    mainChartInstance.options.plugins.annotation.annotations = annotationsConfig;
    mainChartInstance.update();
  }

  function renderForecastTable(predictedData, lastHistoricalVal) {
    tableForecastBody.innerHTML = '';
    let previousVal = parseFloat(lastHistoricalVal);

    predictedData.forEach((row, idx) => {
      const currentVal = parseFloat(row.price);
      const diff = currentVal - previousVal;
      const pctChange = (diff / previousVal) * 100;
      previousVal = currentVal;

      let trendBadge = `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs bg-gray-500/20 text-gray-400 font-semibold border border-gray-500/30 whitespace-nowrap"><i class="fa-solid fa-minus text-xs"></i> Stabil</span>`;
      let diffText = `Rp 0 (0.0%)`;

      if (diff > 0) {
        trendBadge = `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs bg-rose-500/20 text-rose-400 font-bold border border-rose-500/30 shadow-sm whitespace-nowrap"><i class="fa-solid fa-arrow-trend-up text-xs"></i> Naik</span>`;
        diffText = `<span class="text-rose-400 font-semibold whitespace-nowrap">+Rp ${Math.abs(Math.round(diff)).toLocaleString('id-ID')} (+${pctChange.toFixed(1)}%)</span>`;
      } else if (diff < 0) {
        trendBadge = `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30 shadow-sm whitespace-nowrap"><i class="fa-solid fa-arrow-trend-down text-xs"></i> Turun</span>`;
        diffText = `<span class="text-emerald-400 font-semibold whitespace-nowrap">-Rp ${Math.abs(Math.round(diff)).toLocaleString('id-ID')} (${pctChange.toFixed(1)}%)</span>`;
      }

      const tr = document.createElement('tr');
      tr.className = "hover:bg-white/5 transition-colors duration-150";
      tr.innerHTML = `
        <td class="py-3.5 sm:py-4 px-4 sm:px-5 font-semibold text-white whitespace-nowrap">${formatDate(row.date)} <span class="text-xs text-gray-500 font-normal ml-1">(H+${idx + 1})</span></td>
        <td class="py-3.5 sm:py-4 px-4 sm:px-5 font-extrabold text-emerald-400 text-base whitespace-nowrap">Rp ${currentVal.toLocaleString('id-ID')}</td>
        <td class="py-3.5 sm:py-4 px-4 sm:px-5 text-xs font-mono text-gray-300 whitespace-nowrap">Rp ${row.lowerBound.toLocaleString('id-ID')} - Rp ${row.upperBound.toLocaleString('id-ID')}</td>
        <td class="py-3.5 sm:py-4 px-4 sm:px-5 text-xs whitespace-nowrap">${diffText}</td>
        <td class="py-3.5 sm:py-4 px-4 sm:px-5 whitespace-nowrap align-middle">${trendBadge}</td>
      `;
      tableForecastBody.appendChild(tr);
    });
  }

  function renderActionableInsight(historical, predicted) {
    if (!predicted || predicted.length === 0) return;

    const histPrices = historical.map(h => parseFloat(h.price));
    const avgHist = histPrices.reduce((a, b) => a + b, 0) / histPrices.length;

    const predPrices = predicted.map(p => p.price);
    const maxPred = Math.max(...predPrices);
    const ratio = maxPred / avgHist;

    alertInsightCard.classList.remove('hidden', 'bg-emerald-500/10', 'border-emerald-500/30', 'bg-yellow-500/10', 'border-yellow-500/30', 'bg-rose-500/10', 'border-rose-500/30');
    alertIcon.classList.remove('bg-emerald-500/20', 'text-emerald-400', 'bg-yellow-500/20', 'text-yellow-400', 'bg-rose-500/20', 'text-rose-400');
    alertBadge.classList.remove('bg-emerald-500', 'text-white', 'bg-yellow-500', 'text-black', 'bg-rose-500', 'text-white');

    if (ratio >= 1.25) {
      // KRITIS (Naik >= 25% dari rata-rata historis)
      alertInsightCard.classList.add('bg-rose-500/10', 'border-rose-500/30');
      alertIcon.classList.add('bg-rose-500/20', 'text-rose-400');
      alertIcon.innerHTML = `<i class="fa-solid fa-triangle-exclamation animate-bounce"></i>`;
      alertBadge.classList.add('bg-rose-500', 'text-white');
      alertBadge.textContent = 'Kritis / Waspada Lonjakan';
      alertTitle.textContent = 'Peringatan Lonjakan Ekstrem';
      alertDesc.textContent = `Puncak prediksi mencapai Rp ${Math.round(maxPred).toLocaleString('id-ID')} (+${((ratio-1)*100).toFixed(1)}% di atas rata-rata historis). Diperlukan langkah intervensi pasar/stok bahan pokok.`;
    } else if (ratio >= 1.10) {
      // WASPADA (Naik >= 10% dari rata-rata historis)
      alertInsightCard.classList.add('bg-yellow-500/10', 'border-yellow-500/30');
      alertIcon.classList.add('bg-yellow-500/20', 'text-yellow-400');
      alertIcon.innerHTML = `<i class="fa-solid fa-bell animate-pulse"></i>`;
      alertBadge.classList.add('bg-yellow-500', 'text-black');
      alertBadge.textContent = 'Waspada Tren Naik';
      alertTitle.textContent = 'Indikasi Kenaikan Harga';
      alertDesc.textContent = `Puncak prediksi berada di Rp ${Math.round(maxPred).toLocaleString('id-ID')} (+${((ratio-1)*100).toFixed(1)}% dari rata-rata). Fluktuasi ini perlu dipantau secara berkala.`;
    } else {
      // AMAN / STABIL
      alertInsightCard.classList.add('bg-emerald-500/10', 'border-emerald-500/30');
      alertIcon.classList.add('bg-emerald-500/20', 'text-emerald-400');
      alertIcon.innerHTML = `<i class="fa-solid fa-shield-check"></i>`;
      alertBadge.classList.add('bg-emerald-500', 'text-white');
      alertBadge.textContent = 'Aman & Terkendali';
      alertTitle.textContent = 'Stabilitas Pasar Terjaga';
      alertDesc.textContent = `Puncak prediksi berada di Rp ${Math.round(maxPred).toLocaleString('id-ID')}, menunjukkan pergerakan harga komoditas dalam rentang wajar dan stabil.`;
    }
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  }
});
