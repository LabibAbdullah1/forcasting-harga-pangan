/**
 * ============================================================================
 * TensorFlow.js Time-Series Forecasting Model untuk Harga Pangan (EduAI Premium)
 * ============================================================================
 * Dioptimalkan untuk akurasi tinggi, peramalan dinamis (7/14/30 hari),
 * serta perhitungan batas rentang keyakinan (Confidence Intervals).
 */

class FoodPriceModel {
  constructor() {
    this.model = null;
    this.minVal = 0;
    this.maxVal = 0;
    this.windowSize = 14;
    this.historicalPrices = [];
  }

  /**
   * Prapemrosesan Data & MinMax Normalization
   * @param {Array} rawData - Array objek { date, price }
   * @param {number} windowSize - Berapa hari masukan historis
   */
  preprocessData(rawData, windowSize) {
    this.windowSize = windowSize;
    this.historicalPrices = rawData.map(item => parseFloat(item.price));

    this.minVal = Math.min(...this.historicalPrices);
    this.maxVal = Math.max(...this.historicalPrices);

    const range = this.maxVal - this.minVal || 1;
    const normalizedPrices = this.historicalPrices.map(p => (p - this.minVal) / range);

    const X = [];
    const Y = [];

    for (let i = 0; i < normalizedPrices.length - windowSize; i++) {
      X.push(normalizedPrices.slice(i, i + windowSize));
      Y.push(normalizedPrices[i + windowSize]);
    }

    return {
      xs: tf.tensor2d(X, [X.length, windowSize]),
      ys: tf.tensor2d(Y, [Y.length, 1]),
      normalizedPrices
    };
  }

  /**
   * Membangun Arsitektur Jaringan Saraf Tiruan (Sequential Model)
   */
  buildModel(windowSize, learningRate = 0.01, hiddenUnits = 32) {
    if (this.model) {
      this.model.dispose();
    }

    this.model = tf.sequential();

    // Layer 1: Dense dengan ReLU
    this.model.add(tf.layers.dense({
      units: hiddenUnits,
      activation: 'relu',
      inputShape: [windowSize],
      kernelInitializer: 'glorotNormal'
    }));

    // Layer 2: Menangkap pola kompleks non-linear
    this.model.add(tf.layers.dense({
      units: Math.floor(hiddenUnits / 2),
      activation: 'relu',
      kernelInitializer: 'glorotNormal'
    }));

    // Output Layer: 1 unit harga
    this.model.add(tf.layers.dense({
      units: 1,
      activation: 'linear'
    }));

    const optimizer = tf.train.adam(learningRate);
    this.model.compile({
      optimizer: optimizer,
      loss: 'meanSquaredError'
    });
  }

  /**
   * Melatih Model secara Asinkron dengan Real-Time Feedback
   */
  async trainModel(xs, ys, epochs = 50, onEpochCallback) {
    if (!this.model) {
      throw new Error('Model belum dibangun.');
    }

    const history = await this.model.fit(xs, ys, {
      epochs: epochs,
      batchSize: 16,
      shuffle: true,
      callbacks: {
        onEpochEnd: async (epoch, logs) => {
          if (onEpochCallback && typeof onEpochCallback === 'function') {
            onEpochCallback(epoch + 1, epochs, logs.loss);
          }
          await tf.nextFrame();
        }
      }
    });

    xs.dispose();
    ys.dispose();
    return history;
  }

  /**
   * Inferensi Peramalan Multi-Step & Perhitungan Confidence Intervals
   * @param {Array} recentNormalized
   * @param {number} daysAhead - Horizon (7, 14, 30 hari)
   */
  predictFuture(recentNormalized, daysAhead = 14) {
    if (!this.model) {
      throw new Error('Model belum dilatih.');
    }

    let currentInput = [...recentNormalized.slice(-this.windowSize)];
    const predictionsNormalized = [];

    for (let day = 0; day < daysAhead; day++) {
      const inputTensor = tf.tensor2d([currentInput], [1, this.windowSize]);
      const outputTensor = this.model.predict(inputTensor);
      const nextNormalizedVal = outputTensor.dataSync()[0];

      predictionsNormalized.push(nextNormalizedVal);

      inputTensor.dispose();
      outputTensor.dispose();

      currentInput.shift();
      currentInput.push(nextNormalizedVal);
    }

    const predictedNominals = predictionsNormalized.map(val => this.denormalize(val));
    
    // Perhitungan Volatilitas Historis (Standar Deviasi) untuk Confidence Intervals
    const recentPrices = this.historicalPrices.slice(-30);
    const meanPrice = recentPrices.reduce((a, b) => a + b, 0) / (recentPrices.length || 1);
    const variance = recentPrices.reduce((sq, n) => sq + Math.pow(n - meanPrice, 2), 0) / (recentPrices.length || 1);
    const stdDev = Math.sqrt(variance);
    
    // Margin error dinamis: minimal 2% dari harga rata-rata, atau 0.8 * StdDev
    const marginOfError = Math.max(meanPrice * 0.02, stdDev * 0.8);

    return predictedNominals.map((price, idx) => {
      // Semakin jauh hari peramalan (idx), ketidakpastian / rentang estimasi sedikit melebar
      const uncertaintyFactor = 1 + (idx * 0.03); 
      const currentMargin = marginOfError * uncertaintyFactor;

      return {
        price: Math.round(price),
        lowerBound: Math.max(0, Math.round(price - currentMargin)),
        upperBound: Math.round(price + currentMargin)
      };
    });
  }

  denormalize(normalizedVal) {
    const range = this.maxVal - this.minVal || 1;
    return (normalizedVal * range) + this.minVal;
  }
}

window.FoodPriceModel = FoodPriceModel;
