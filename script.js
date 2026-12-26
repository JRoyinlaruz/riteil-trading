
"use strict";

(() => {
  const API = "https://data-api.binance.vision/api/v3";

  const state = {
    symbol: "BTCUSDT",
    interval: "1h",
    watchlist: ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "ADAUSDT"],
    candles: [],
    chart: null,
    candleSeries: null,
    smaSeries: null,
    emaSeries: null,
    rsiChart: null,
    rsiSeries: null,
    macdChart: null,
    macdSeries: null,
    signalSeries: null,
    showSMA: false,
    showEMA: false,
    showBB: false,
    loading: false
  };

  const $ = id => document.getElementById(id);

  const fmt = value => {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    return n.toLocaleString("en-US", {
      minimumFractionDigits: n < 1 ? 4 : 2,
      maximumFractionDigits: n < 1 ? 6 : 2
    });
  };

  const compact = value => {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    return new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 2
    }).format(n);
  };

  const percent = value => {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
  };

  function setText(id, value) {
    const el = $(id);
    if (el) el.textContent = value;
  }

  async function api(path, params = {}) {
    const url = new URL(API + path);
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.set(key, value);
    });

    const response = await fetch(url, {
      headers: { Accept: "application/json" }
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    return response.json();
  }

  function setConnection(online) {
    setText("connectionStatus", online ? "Рынок онлайн" : "Нет соединения");
    const dot = document.querySelector(".live-dot");
    if (dot) dot.style.background = online ? "#20c997" : "#ff5c70";
  }

  function chartOptions(element, height) {
    return {
      width: element.clientWidth,
      height,
      layout: {
        background: { color: "#111925" },
        textColor: "#8291a6"
      },
      grid: {
        vertLines: { color: "#25334655" },
        horzLines: { color: "#25334655" }
      },
      rightPriceScale: {
        borderColor: "#253346"
      },
      timeScale: {
        borderColor: "#253346",
        timeVisible: true,
        secondsVisible: false
      },
      crosshair: { mode: 1 }
    };
  }

  function initCharts() {
    if (!window.LightweightCharts) {
      setConnection(false);
      console.error("Lightweight Charts library not loaded");
      return;
    }

    const main = $("mainChart");
    if (!main || state.chart) return;

    state.chart = LightweightCharts.createChart(
      main,
      chartOptions(main, 390)
    );

    state.candleSeries = state.chart.addCandlestickSeries({
      upColor: "#20c997",
      downColor: "#ff5c70",
      borderUpColor: "#20c997",
      borderDownColor: "#ff5c70",
      wickUpColor: "#20c997",
      wickDownColor: "#ff5c70"
    });

    state.smaSeries = state.chart.addLineSeries({
      color: "#e8bd65",
      lineWidth: 2,
      title: "SMA"
    });

    state.emaSeries = state.chart.addLineSeries({
      color: "#4d9fff",
      lineWidth: 2,
      title: "EMA"
    });

    const rsi = $("rsiChart");
    if (rsi) {
      state.rsiChart = LightweightCharts.createChart(
        rsi,
        chartOptions(rsi, 135)
      );

      state.rsiSeries = state.rsiChart.addLineSeries({
        color: "#b197fc",
        lineWidth: 2
      });
    }

    const macd = $("macdChart");
    if (macd) {
      state.macdChart = LightweightCharts.createChart(
        macd,
        chartOptions(macd, 135)
      );

      state.macdSeries = state.macdChart.addLineSeries({
        color: "#4d9fff",
        lineWidth: 2
      });

      state.signalSeries = state.macdChart.addLineSeries({
        color: "#e8bd65",
        lineWidth: 2
      });
    }
  }

  function calculateSMA(values, period) {
    return values.map((value, index) => {
      if (index < period - 1) return null;

      const slice = values.slice(index - period + 1, index + 1);
      return slice.reduce((sum, item) => sum + item, 0) / period;
    });
  }

  function calculateEMA(values, period) {
    const result = new Array(values.length).fill(null);
    if (values.length < period) return result;

    const multiplier = 2 / (period + 1);
    let previous = values.slice(0, period)
      .reduce((sum, item) => sum + item, 0) / period;

    result[period - 1] = previous;

    for (let i = period; i < values.length; i++) {
      previous = (values[i] - previous) * multiplier + previous;
      result[i] = previous;
    }

    return result;
  }

  function calculateRSI(values, period = 14) {
    const result = new Array(values.length).fill(null);
    if (values.length <= period) return result;

    let gains = 0;
    let losses = 0;

    for (let i = 1; i <= period; i++) {
      const diff = values[i] - values[i - 1];
      if (diff >= 0) gains += diff;
      else losses += Math.abs(diff);
    }

    let avgGain = gains / period;
    let avgLoss = losses / period;

    result[period] = avgLoss === 0
      ? 100
      : 100 - 100 / (1 + avgGain / avgLoss);

    for (let i = period + 1; i < values.length; i++) {
      const diff = values[i] - values[i - 1];
      avgGain = (avgGain * (period - 1) + Math.max(diff, 0)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0)) / period;

      result[i] = avgLoss === 0
        ? 100
        : 100 - 100 / (1 + avgGain / avgLoss);
    }

    return result;
  }

  function makeLine(times, values) {
    return values
      .map((value, index) => ({
        time: times[index],
        value
      }))
      .filter(point => Number.isFinite(point.value));
  }

  function updateIndicators(candles) {
    const closes = candles.map(c => c.close);
    const times = candles.map(c => c.time);

    const sma = calculateSMA(closes, 20);
    const ema = calculateEMA(closes, 20);
    const rsi = calculateRSI(closes, 14);

    const fast = calculateEMA(closes, 12);
    const slow = calculateEMA(closes, 26);

    const macd = closes.map((_, i) => {
      if (fast[i] === null || slow[i] === null) return null;
      return fast[i] - slow[i];
    });

    const macdForSignal = macd.map(value => value ?? 0);
    const signal = calculateEMA(macdForSignal, 9);

    state.smaSeries.setData(makeLine(times, sma));
    state.emaSeries.setData(makeLine(times, ema));

    state.smaSeries.applyOptions({ visible: state.showSMA });
    state.emaSeries.applyOptions({ visible: state.showEMA });

    if (state.rsiSeries) {
      state.rsiSeries.setData(makeLine(times, rsi));
      state.rsiChart.timeScale().fitContent();
    }

    if (state.macdSeries && state.signalSeries) {
      state.macdSeries.setData(makeLine(times, macd));
      state.signalSeries.setData(makeLine(times, signal));
      state.macdChart.timeScale().fitContent();
    }

    const lastRSI = [...rsi].reverse().find(Number.isFinite);
    setText("rsiValue", lastRSI === undefined ? "—" : lastRSI.toFixed(2));
  }

  async function loadChart() {
    if (state.loading) return;
    state.loading = true;

    try {
      const data = await api("/klines", {
        symbol: state.symbol,
        interval: state.interval,
        limit: 200
      });

      const candles = data.map(item => ({
        time: Math.floor(item[0] / 1000),
        open: Number(item[1]),
        high: Number(item[2]),
        low: Number(item[3]),
        close: Number(item[4])
      }));

      state.candles = candles;
      initCharts();

      state.candleSeries.setData(candles);
      updateIndicators(candles);
      state.chart.timeScale().fitContent();

      const last = candles[candles.length - 1];

      setText("activeSymbol", state.symbol);
      setText("chartSymbolLabel", state.symbol);
      setText("sideSymbol", state.symbol);
      setText("currentPrice", "$" + fmt(last.close));
      setText("sidePrice", "$" + fmt(last.close));

      await loadTicker();
      setConnection(true);

    } catch (error) {
      console.error("Chart loading error:", error);
      setConnection(false);
    } finally {
      state.loading = false;
    }
  }

  async function loadTicker() {
    const ticker = await api("/ticker/24hr", {
      symbol: state.symbol
    });

    const change = Number(ticker.priceChangePercent);

    setText("currentPrice", "$" + fmt(ticker.lastPrice));
    setText("priceChange", percent(change));
    setText("highPrice", "$" + fmt(ticker.highPrice));
    setText("lowPrice", "$" + fmt(ticker.lowPrice));
    setText("volume", "$" + compact(ticker.quoteVolume));
    setText("sidePrice", "$" + fmt(ticker.lastPrice));

    const changeEl = $("priceChange");
    if (changeEl) {
      changeEl.className = change >= 0 ? "positive" : "negative";
    }
  }

  async function loadMarket() {
    try {
      const tickers = await api("/ticker/24hr");
      const filtered = tickers
        .filter(item => state.watchlist.includes(item.symbol))
        .sort((a, b) => Number(b.quoteVolume) - Number(a.quoteVolume));

      const tbody = $("marketRows");
      if (!tbody) return;

      if (!filtered.length) {
        tbody.innerHTML = '<tr><td colspan="4">Добавьте активы в избранное.</td></tr>';
        return;
      }

      tbody.innerHTML = filtered.map(item => {
        const change = Number(item.priceChangePercent);
        return `
          <tr>
            <td><strong>${item.symbol}</strong></td>
            <td>$${fmt(item.lastPrice)}</td>
            <td class="${change >= 0 ? "positive" : "negative"}">${percent(change)}</td>
            <td>${compact(item.quoteVolume)}</td>
          </tr>
        `;
      }).join("");

    } catch (error) {
      console.error("Market error:", error);
    }
  }

  function renderWatchlist() {
    const container = $("watchlist");
    if (!container) return;

    container.innerHTML = state.watchlist.map(symbol => `
      <div class="watch-item ${symbol === state.symbol ? "selected" : ""}" data-symbol="${symbol}">
        <div>
          <strong>${symbol}</strong>
          <small>BINANCE · SPOT</small>
        </div>
        <button class="remove-symbol" data-remove="${symbol}" title="Удалить">×</button>
      </div>
    `).join("");

    container.querySelectorAll("[data-symbol]").forEach(item => {
      item.addEventListener("click", event => {
        if (event.target.closest("[data-remove]")) return;
        selectSymbol(item.dataset.symbol);
      });
    });

    container.querySelectorAll("[data-remove]").forEach(button => {
      button.addEventListener("click", event => {
        event.stopPropagation();
        state.watchlist = state.watchlist.filter(
          symbol => symbol !== button.dataset.remove
        );
        saveWatchlist();
        renderWatchlist();
        loadMarket();
      });
    });
  }

  function saveWatchlist() {
    localStorage.setItem(
      "riteil_watchlist",
      JSON.stringify(state.watchlist)
    );
  }

  function loadSavedWatchlist() {
    try {
      const saved = JSON.parse(
        localStorage.getItem("riteil_watchlist") || "null"
      );

      if (Array.isArray(saved)) {
        state.watchlist = saved.filter(symbol =>
          /^[A-Z0-9]{5,20}$/.test(symbol)
        );
      }
    } catch {
      state.watchlist = ["BTCUSDT", "ETHUSDT"];
    }
  }

  async function selectSymbol(symbol) {
    const normalized = symbol.trim().toUpperCase();

    if (!/^[A-Z0-9]{5,20}$/.test(normalized)) {
      alert("Проверьте название торговой пары.");
      return;
    }

    state.symbol = normalized;
    renderWatchlist();
    await loadChart();
  }

  async function addSymbol() {
    const input = $("addSymbolInput");
    const symbol = input?.value.trim().toUpperCase();

    if (!symbol) return;

    if (!/^[A-Z0-9]{5,20}$/.test(symbol)) {
      alert("Некорректное название актива.");
      return;
    }

    try {
      await api("/ticker/price", { symbol });

      if (!state.watchlist.includes(symbol)) {
        state.watchlist.push(symbol);
        saveWatchlist();
      }

      input.value = "";
      renderWatchlist();
      loadMarket();
      selectSymbol(symbol);

    } catch {
      alert("Не удалось найти такую пару на Binance.");
    }
  }

  function bindEvents() {
    document.querySelectorAll("[data-interval]").forEach(button => {
      button.addEventListener("click", () => {
        state.interval = button.dataset.interval;

        document.querySelectorAll("[data-interval]").forEach(item => {
          item.classList.toggle("active", item === button);
        });

        loadChart();
      });
    });

    $("searchButton")?.addEventListener("click", () => {
      selectSymbol($("symbolSearch").value);
    });

    $("symbolSearch")?.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        selectSymbol(event.target.value);
      }
    });

    $("addSymbolButton")?.addEventListener("click", addSymbol);

    $("addSymbolInput")?.addEventListener("keydown", event => {
      if (event.key === "Enter") addSymbol();
    });

    $("refreshButton")?.addEventListener("click", () => {
      loadChart();
      loadMarket();
    });

    $("smaButton")?.addEventListener("click", event => {
      state.showSMA = !state.showSMA;
      event.currentTarget.classList.toggle("active", state.showSMA);
      if (state.candles.length) updateIndicators(state.candles);
    });

    $("emaButton")?.addEventListener("click", event => {
      state.showEMA = !state.showEMA;
      event.currentTarget.classList.toggle("active", state.showEMA);
      if (state.candles.length) updateIndicators(state.candles);
    });

    $("bbButton")?.addEventListener("click", event => {
      state.showBB = !state.showBB;
      event.currentTarget.classList.toggle("active", state.showBB);
      // Bollinger Bands можно добавить отдельными линиями в следующем обновлении.
    });

    $("clearWatchlist")?.addEventListener("click", () => {
      state.watchlist = ["BTCUSDT", "ETHUSDT"];
      saveWatchlist();
      renderWatchlist();
      loadMarket();
    });
  }

  function updateClock() {
    setText("clock", new Date().toLocaleTimeString("ru-RU"));
  }

  function resizeCharts() {
    if (state.chart && $("mainChart")) {
      state.chart.applyOptions({
        width: $("mainChart").clientWidth
      });
    }

    if (state.rsiChart && $("rsiChart")) {
      state.rsiChart.applyOptions({
        width: $("rsiChart").clientWidth
      });
    }

    if (state.macdChart && $("macdChart")) {
      state.macdChart.applyOptions({
        width: $("macdChart").clientWidth
      });
    }
  }

  async function start() {
    loadSavedWatchlist();
    bindEvents();
    initCharts();
    renderWatchlist();

    await loadChart();
    await loadMarket();

    updateClock();
    setInterval(updateClock, 1000);

    setInterval(() => {
      loadChart();
      loadMarket();
    }, 30000);

    window.addEventListener("resize", resizeCharts);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
