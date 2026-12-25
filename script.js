/* =====================================================
   RITEIL TRADING V9.0
   MARKET INTELLIGENCE TERMINAL
   SUPABASE + GOOGLE AUTH + COMMUNITY CHAT
   BINANCE PUBLIC DATA — READ ONLY
   ===================================================== */

"use strict";

/* ================= CONFIGURATION ================= */

const SUPABASE_URL = "https://avnbuowbqnezslwercvo.supabase.co";
const SUPABASE_KEY = "sb_publishable_bCy1Ze8u_PjeaYabAUvRPQ_zvT1v-YP";
const BINANCE_API = "https://data-api.binance.vision/api/v3";

const supabaseClient = window.supabase?.createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

const $ = id => document.getElementById(id);

const coins = [
  { symbol: "BTCUSDT", name: "Bitcoin", short: "BTC" },
  { symbol: "ETHUSDT", name: "Ethereum", short: "ETH" },
  { symbol: "BNBUSDT", name: "BNB", short: "BNB" },
  { symbol: "SOLUSDT", name: "Solana", short: "SOL" },
  { symbol: "XRPUSDT", name: "XRP", short: "XRP" },
  { symbol: "ADAUSDT", name: "Cardano", short: "ADA" },
  { symbol: "DOGEUSDT", name: "Dogecoin", short: "DOGE" },
  { symbol: "TRXUSDT", name: "TRON", short: "TRX" },
  { symbol: "AVAXUSDT", name: "Avalanche", short: "AVAX" },
  { symbol: "LINKUSDT", name: "Chainlink", short: "LINK" },
  { symbol: "DOTUSDT", name: "Polkadot", short: "DOT" },
  { symbol: "LTCUSDT", name: "Litecoin", short: "LTC" },
  { symbol: "BCHUSDT", name: "Bitcoin Cash", short: "BCH" },
  { symbol: "ATOMUSDT", name: "Cosmos", short: "ATOM" },
  { symbol: "NEARUSDT", name: "NEAR Protocol", short: "NEAR" },
  { symbol: "ETCUSDT", name: "Ethereum Classic", short: "ETC" }
];

const intervals = ["1m", "5m", "15m", "1h", "4h", "1d"];

let currentUser = null;
let currentCoin = coins[0];
let currentInterval = "15m";

let tickerData = [];
let candles = [];
let watchlist = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];

let chart = null;
let candleSeries = null;
let volumeSeries = null;
let smaSeries = null;
let emaSeries = null;
let bbUpperSeries = null;
let bbMiddleSeries = null;
let bbLowerSeries = null;

let showSMA = false;
let showEMA = false;
let showBB = false;
let showVolume = true;

let activeDrawing = "cursor";
let drawingLines = [];
let chatChannel = null;

let marketTimer = null;
let saveTimer = null;
let chartResizeObserver = null;

let cloudRecordKey = "user_id";
let cloudLoaded = false;
let appStarted = false;
let openingApp = false;
let sendingMessage = false;

let settings = {
  theme: "dark",
  symbol: "BTCUSDT",
  interval: "15m"
};

/* ================= HELPERS ================= */

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function showNotice(id, message, isError = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = message || "";
  element.classList.toggle("negative", isError);
  element.classList.toggle("positive", !isError && Boolean(message));
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function formatPrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";

  return number.toLocaleString("en-US", {
    minimumFractionDigits: number < 1 ? 4 : 2,
    maximumFractionDigits: number < 1 ? 6 : 2
  });
}

function formatCompact(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";

  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2
  }).format(number);
}

function formatPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";

  return `${number >= 0 ? "+" : ""}${number.toFixed(2)}%`;
}

function setChangeClass(element, value) {
  if (!element) return;

  element.classList.remove("positive", "negative");

  if (Number(value) > 0) element.classList.add("positive");
  if (Number(value) < 0) element.classList.add("negative");
}

function getDisplayName(user = currentUser) {
  return (
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email?.split("@")[0] ||
    "RITEIL User"
  );
}

function localSettingsKey() {
  return currentUser
    ? `riteil_settings_${currentUser.id}`
    : "riteil_settings_guest";
}

function readLocalSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(localSettingsKey()) || "{}");
    settings = { ...settings, ...saved };

    if (Array.isArray(saved.watchlist)) {
      watchlist = saved.watchlist.filter(symbol =>
        coins.some(coin => coin.symbol === symbol)
      );
    }

    showSMA = saved.showSMA === true;
    showEMA = saved.showEMA === true;
    showBB = saved.showBB === true;
    showVolume = saved.showVolume !== false;
  } catch (error) {
    console.warn("Local settings read:", error);
  }
}

function saveLocalSettings() {
  try {
    const payload = {
      ...settings,
      watchlist,
      showSMA,
      showEMA,
      showBB,
      showVolume
    };

    localStorage.setItem(localSettingsKey(), JSON.stringify(payload));
  } catch (error) {
    console.warn("Local settings save:", error);
  }
}

/* ================= AUTHENTICATION ================= */

function showAuthScreen() {
  $("authScreen")?.classList.remove("hidden");
  $("appShell")?.classList.add("hidden");
}

function showApplication() {
  $("authScreen")?.classList.add("hidden");
  $("appShell")?.classList.remove("hidden");
}

async function loginWithGoogle() {
  const button = $("googleLoginButton");
  if (!supabaseClient) {
    showNotice("authMessage", "Supabase не загрузился. Обнови страницу.", true);
    return;
  }

  button.disabled = true;
  showNotice("authMessage", "Переход к Google…");

  try {
    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin + window.location.pathname
      }
    });

    if (error) throw error;
  } catch (error) {
    console.error("Google login:", error);
    showNotice("authMessage", "Ошибка входа: " + error.message, true);
    button.disabled = false;
  }
}

async function logout() {
  try {
    stopMarketRefresh();
    await stopChat();

    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;

    currentUser = null;
    appStarted = false;
    showAuthScreen();
  } catch (error) {
    console.error("Logout:", error);
    alert("Не удалось выйти: " + error.message);
  }
}

/* ================= STARTUP ================= */

async function startApplication() {
  if (!supabaseClient) {
    showAuthScreen();
    showNotice("authMessage", "Не удалось загрузить библиотеку Supabase.", true);
    return;
  }

  $("googleLoginButton")?.addEventListener("click", loginWithGoogle);
  $("logoutButton")?.addEventListener("click", logout);

  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      currentUser = null;
      appStarted = false;
      stopMarketRefresh();
      stopChat();
      showAuthScreen();
      return;
    }

    if (session?.user) {
      currentUser = session.user;
      Promise.resolve().then(() => openApplication(session.user));
    }
  });

  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;

    if (data.session?.user) {
      await openApplication(data.session.user);
    } else {
      showAuthScreen();
    }
  } catch (error) {
    console.error("Session startup:", error);
    showAuthScreen();
    showNotice("authMessage", "Ошибка проверки входа: " + error.message, true);
  }
}

async function openApplication(user) {
  if (openingApp || appStarted) return;

  openingApp = true;
  currentUser = user;

  try {
    showApplication();

    setText("userEmail", user.email || "Пользователь");
    setText("profileEmail", user.email || "—");
    setText("profileName", getDisplayName(user));

    readLocalSettings();
    await loadCloudSettings();

    if (coins.some(coin => coin.symbol === settings.symbol)) {
      currentCoin = coins.find(coin => coin.symbol === settings.symbol);
    }

    if (intervals.includes(settings.interval)) {
      currentInterval = settings.interval;
    }

    applyTheme();
    initializeNavigation();
    initializeControls();
    initializeChat();

    renderCoins();
    renderWatchlist();
    updateControlStates();

    appStarted = true;

    await Promise.allSettled([
      loadAllTickers(),
      loadChartData(),
      loadChat()
    ]);

    startMarketRefresh();
    setConnection(true, "Подключено");
    setText("saveStatus", "Синхронизация готова");
  } catch (error) {
    console.error("Application startup:", error);
    setConnection(false, "Ошибка запуска");
    showNotice("authMessage", "Ошибка запуска: " + error.message, true);
  } finally {
    openingApp = false;
  }
}

/* ================= SUPABASE SETTINGS ================= */

/*
  Поддержка двух распространённых вариантов ключа:
  user_data.user_id или user_data.id.

  При ошибке облачного хранилища приложение продолжает
  работать с локальными настройками.
*/

async function loadCloudSettings() {
  if (!currentUser) return;

  cloudLoaded = false;

  const attempts = ["user_id", "id"];

  for (const key of attempts) {
    try {
      const { data, error } = await supabaseClient
        .from("user_data")
        .select("*")
        .eq(key, currentUser.id)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        cloudRecordKey = key;

        if (data.settings && typeof data.settings === "object") {
          settings = { ...settings, ...data.settings };
        }

        if (Array.isArray(data.settings?.watchlist)) {
          watchlist = data.settings.watchlist.filter(symbol =>
            coins.some(coin => coin.symbol === symbol)
          );
        }

        showSMA = data.settings?.showSMA === true;
        showEMA = data.settings?.showEMA === true;
        showBB = data.settings?.showBB === true;
        showVolume = data.settings?.showVolume !== false;

        cloudLoaded = true;
        saveLocalSettings();
        return;
      }

      cloudRecordKey = key;
      cloudLoaded = true;
      return;
    } catch (error) {
      console.warn(`Settings lookup by ${key}:`, error);
    }
  }

  console.warn("Cloud settings unavailable. Local settings will be used.");
  setText("saveStatus", "Локальные настройки");
  cloudLoaded = true;
}

function saveSettings() {
  settings = {
    ...settings,
    symbol: currentCoin.symbol,
    interval: currentInterval,
    watchlist,
    showSMA,
    showEMA,
    showBB,
    showVolume,
    theme: $("themeSelect")?.value || settings.theme || "dark"
  };

  saveLocalSettings();
  applyTheme();

  if (!currentUser || !cloudLoaded) {
    setText("saveStatus", "Сохранено локально");
    return;
  }

  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveCloudSettings, 500);
}

async function saveCloudSettings() {
  if (!currentUser) return;

  const payload = {
    settings: {
      ...settings,
      watchlist,
      showSMA,
      showEMA,
      showBB,
      showVolume
    },
    drawings: {}
  };

  const key = cloudRecordKey || "user_id";

  try {
    const { data: existing, error: lookupError } = await supabaseClient
      .from("user_data")
      .select(key)
      .eq(key, currentUser.id)
      .maybeSingle();

    if (lookupError) throw lookupError;

    if (existing) {
      const { error } = await supabaseClient
        .from("user_data")
        .update(payload)
        .eq(key, currentUser.id);

      if (error) throw error;
    } else {
      const insertPayload = {
        ...payload,
        [key]: currentUser.id
      };

      const { error } = await supabaseClient
        .from("user_data")
        .insert(insertPayload);

      if (error) throw error;
    }

    setText("saveStatus", "Облако синхронизировано");
  } catch (error) {
    console.error("Cloud settings save:", error);
    setText("saveStatus", "Сохранено локально · ошибка облака");
  }
}

/* ================= THEME ================= */

function applyTheme() {
  const theme = settings.theme === "light" ? "light" : "dark";
  document.body.classList.toggle("light", theme === "light");

  const selector = $("themeSelect");
  if (selector) selector.value = theme;

  if (chart) updateChartTheme();
}

function updateChartTheme() {
  if (!chart) return;

  const light = settings.theme === "light";

  chart.applyOptions({
    layout: {
      background: { color: light ? "#ffffff" : "#0e1929" },
      textColor: light ? "#53657b" : "#91a2b8"
    },
    grid: {
      vertLines: { color: light ? "#edf1f6" : "#1b2c43" },
      horzLines: { color: light ? "#edf1f6" : "#1b2c43" }
    },
    rightPriceScale: {
      borderColor: light ? "#d8e1ec" : "#243750"
    },
    timeScale: {
      borderColor: light ? "#d8e1ec" : "#243750"
    }
  });
}

/* ================= NAVIGATION ================= */

function initializeNavigation() {
  document.querySelectorAll(".nav-item[data-page]").forEach(button => {
    if (button.dataset.ready === "true") return;
    button.dataset.ready = "true";

    button.addEventListener("click", () => {
      showPage(button.dataset.page);
    });
  });

  document.querySelectorAll("[data-goto]").forEach(button => {
    if (button.dataset.ready === "true") return;
    button.dataset.ready = "true";

    button.addEventListener("click", () => showPage(button.dataset.goto));
  });
}

function showPage(name) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.toggle("active", page.id === `page-${name}`);
  });

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle("active", button.dataset.page === name);
  });

  if (name === "charts") {
    setTimeout(() => {
      createChart();
      chart?.resize($("chart").clientWidth || 800, 430);
      if (!candles.length) loadChartData();
    }, 80);
  }

  if (name === "watchlist") renderWatchlist();
  if (name === "chat") loadChat();
  if (name === "scanner") renderScanner();
}

/* ================= BINANCE API ================= */

async function apiRequest(path) {
  const response = await fetch(`${BINANCE_API}${path}`, {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Binance API: HTTP ${response.status}`);
  }

  return response.json();
}

async function loadAllTickers() {
  try {
    const symbols = coins.map(coin => coin.symbol);
    const query = encodeURIComponent(JSON.stringify(symbols));

    const data = await apiRequest(`/ticker/24hr?symbols=${query}`);

    tickerData = Array.isArray(data) ? data : [];

    renderDashboard();
    renderScanner();
    renderWatchlist();
    renderCoins();

    setConnection(true, "Рынок подключён");
  } catch (error) {
    console.error("Ticker loading:", error);
    setConnection(false, "Нет данных рынка");
  }
}

function getTicker(symbol) {
  return tickerData.find(item => item.symbol === symbol);
}

function renderDashboard() {
  const mainSymbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"];

  mainSymbols.forEach(symbol => {
    const ticker = getTicker(symbol);
    const short = symbol.replace("USDT", "");

    if (!ticker) return;

    setText(`dash${short}`, "$" + formatPrice(ticker.lastPrice));

    const changeElement = $(`dash${short}Change`);
    if (changeElement) {
      changeElement.textContent = formatPercent(ticker.priceChangePercent);
      setChangeClass(changeElement, ticker.priceChangePercent);
    }
  });

  const body = $("dashboardMarkets");
  if (body) {
    body.innerHTML = coins.slice(0, 10).map(coin => {
      const ticker = getTicker(coin.symbol);

      if (!ticker) {
        return `<tr><td>${escapeHTML(coin.name)}</td><td colspan="3">Нет данных</td></tr>`;
      }

      const change = Number(ticker.priceChangePercent);

      return `
        <tr>
          <td><b>${escapeHTML(coin.short)}</b> · ${escapeHTML(coin.name)}</td>
          <td>$${formatPrice(ticker.lastPrice)}</td>
          <td class="${change >= 0 ? "positive" : "negative"}">${formatPercent(change)}</td>
          <td>$${formatCompact(ticker.quoteVolume)}</td>
        </tr>
      `;
    }).join("");
  }

  const activity = $("dashboardActivity");
  if (activity) {
    activity.innerHTML = mainSymbols.map(symbol => {
      const ticker = getTicker(symbol);
      if (!ticker) return "";

      return `
        <div class="activity-row">
          <span>${escapeHTML(symbol)}</span>
          <b>$${formatPrice(ticker.lastPrice)}</b>
          <span class="${Number(ticker.priceChangePercent) >= 0 ? "positive" : "negative"}">
            ${formatPercent(ticker.priceChangePercent)}
          </span>
        </div>
      `;
    }).join("");
  }
}

function renderScanner() {
  const body = $("scannerTable");
  if (!body) return;

  if (!tickerData.length) {
    body.innerHTML = `<tr><td colspan="6">Рыночные данные пока недоступны.</td></tr>`;
    return;
  }

  const sorted = [...tickerData].sort(
    (a, b) => Number(b.quoteVolume) - Number(a.quoteVolume)
  );

  body.innerHTML = sorted.map(ticker => {
    const coin = coins.find(item => item.symbol === ticker.symbol);
    if (!coin) return "";

    const change = Number(ticker.priceChangePercent);

    return `
      <tr>
        <td><b>${escapeHTML(coin.short)}</b> · ${escapeHTML(coin.name)}</td>
        <td>$${formatPrice(ticker.lastPrice)}</td>
        <td class="${change >= 0 ? "positive" : "negative"}">${formatPercent(change)}</td>
        <td>$${formatPrice(ticker.highPrice)}</td>
        <td>$${formatPrice(ticker.lowPrice)}</td>
        <td>$${formatCompact(ticker.quoteVolume)}</td>
      </tr>
    `;
  }).join("");
}

function setConnection(online, message) {
  const dot = $("connectionDot");
  if (dot) {
    dot.classList.toggle("online", online);
    dot.classList.toggle("offline", !online);
  }
  setText("connectionStatus", message);
}

/* ================= CHART ================= */

function createChart() {
  const container = $("chart");

  if (!container || !window.LightweightCharts) {
    showNotice("chartError", "Библиотека графиков не загрузилась.", true);
    return;
  }

  if (chart) return;

  try {
    chart = LightweightCharts.createChart(container, {
      width: container.clientWidth || 800,
      height: 430,
      layout: {
        background: { color: "#0e1929" },
        textColor: "#91a2b8"
      },
      grid: {
        vertLines: { color: "#1b2c43" },
        horzLines: { color: "#1b2c43" }
      },
      crosshair: {
        mode: LightweightCharts.CrosshairMode.Normal
      },
      rightPriceScale: { borderColor: "#243750" },
      timeScale: {
        borderColor: "#243750",
        timeVisible: true,
        secondsVisible: false
      },
      handleScroll: true,
      handleScale: true
    });

    candleSeries = chart.addCandlestickSeries({
      upColor: "#20c997",
      downColor: "#f06c76",
      borderUpColor: "#20c997",
      borderDownColor: "#f06c76",
      wickUpColor: "#20c997",
      wickDownColor: "#f06c76"
    });

    volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "",
      scaleMargins: { top: 0.82, bottom: 0 }
    });

    smaSeries = chart.addLineSeries({
      color: "#f4c95d",
      lineWidth: 2,
      priceLineVisible: false
    });

    emaSeries = chart.addLineSeries({
      color: "#5b9cff",
      lineWidth: 2,
      priceLineVisible: false
    });

    bbUpperSeries = chart.addLineSeries({
      color: "#a78bfa",
      lineWidth: 1,
      priceLineVisible: false
    });

    bbMiddleSeries = chart.addLineSeries({
      color: "#8b7bd1",
      lineWidth: 1,
      priceLineVisible: false
    });

    bbLowerSeries = chart.addLineSeries({
      color: "#a78bfa",
      lineWidth: 1,
      priceLineVisible: false
    });

    chart.subscribeClick(handleChartClick);

    if (window.ResizeObserver) {
      chartResizeObserver = new ResizeObserver(() => {
        if (!chart || !container.clientWidth) return;
        chart.resize(container.clientWidth, 430);
      });
      chartResizeObserver.observe(container);
    }

    updateChartTheme();
    updateControlStates();
  } catch (error) {
    console.error("Chart initialization:", error);
    showNotice("chartError", error.message, true);
  }
}

async function loadChartData() {
  createChart();

  if (!chart || !candleSeries) return;

  setText("chartStatus", "Загрузка исторических данных…");
  showNotice("chartError", "");

  try {
    const params = new URLSearchParams({
      symbol: currentCoin.symbol,
      interval: currentInterval,
      limit: "500"
    });

    const data = await apiRequest(`/klines?${params.toString()}`);

    candles = data.map(item => ({
      time: Math.floor(Number(item[0]) / 1000),
      open: Number(item[1]),
      high: Number(item[2]),
      low: Number(item[3]),
      close: Number(item[4]),
      volume: Number(item[5])
    }));

    candleSeries.setData(candles);

    volumeSeries.setData(candles.map(item => ({
      time: item.time,
      value: item.volume,
      color: item.close >= item.open
        ? "rgba(32,201,151,.45)"
        : "rgba(240,108,118,.45)"
    })));

    chart.timeScale().fitContent();

    setText("assetName", currentCoin.name);
    setText("assetSymbol", currentCoin.symbol);
    setText("chartStatus", `Загружено свечей: ${candles.length}`);

    updateIndicators();
    updateInformation();
    updateControlStates();
  } catch (error) {
    console.error("Chart data:", error);
    setText("chartStatus", "Не удалось загрузить график.");
    showNotice("chartError", error.message, true);
  }
}

function updateInformation() {
  if (!candles.length) return;

  const last = candles[candles.length - 1];
  const change = last.open
    ? ((last.close - last.open) / last.open) * 100
    : 0;

  setText("currentPrice", "$" + formatPrice(last.close));
  setText("priceChange", formatPercent(change));
  setChangeClass($("priceChange"), change);

  setText("openPrice", "$" + formatPrice(last.open));
  setText("highPrice", "$" + formatPrice(last.high));
  setText("lowPrice", "$" + formatPrice(last.low));
  setText("volumeValue", formatCompact(last.volume));
}

/* ================= INDICATORS ================= */

function calculateSMA(period = 20) {
  const result = [];

  for (let i = period - 1; i < candles.length; i++) {
    const slice = candles.slice(i - period + 1, i + 1);
    const average = slice.reduce((sum, item) => sum + item.close, 0) / period;

    result.push({ time: candles[i].time, value: average });
  }

  return result;
}

function calculateEMA(period = 20) {
  if (candles.length < period) return [];

  const result = [];
  const multiplier = 2 / (period + 1);

  let previous = candles
    .slice(0, period)
    .reduce((sum, item) => sum + item.close, 0) / period;

  result.push({ time: candles[period - 1].time, value: previous });

  for (let i = period; i < candles.length; i++) {
    previous = (candles[i].close - previous) * multiplier + previous;
    result.push({ time: candles[i].time, value: previous });
  }

  return result;
}

function calculateBollinger(period = 20, multiplier = 2) {
  const upper = [];
  const middle = [];
  const lower = [];

  for (let i = period - 1; i < candles.length; i++) {
    const values = candles
      .slice(i - period + 1, i + 1)
      .map(item => item.close);

    const mean = values.reduce((a, b) => a + b, 0) / period;
    const variance = values.reduce(
      (sum, value) => sum + Math.pow(value - mean, 2),
      0
    ) / period;

    const deviation = Math.sqrt(variance);

    upper.push({ time: candles[i].time, value: mean + multiplier * deviation });
    middle.push({ time: candles[i].time, value: mean });
    lower.push({ time: candles[i].time, value: mean - multiplier * deviation });
  }

  return { upper, middle, lower };
}

function calculateRSI(period = 14) {
  if (candles.length <= period) return null;

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const change = candles[i].close - candles[i - 1].close;
    if (change > 0) gains += change;
    else losses += Math.abs(change);
  }

  let averageGain = gains / period;
  let averageLoss = losses / period;

  for (let i = period + 1; i < candles.length; i++) {
    const change = candles[i].close - candles[i - 1].close;

    averageGain = (
      averageGain * (period - 1) + Math.max(change, 0)
    ) / period;

    averageLoss = (
      averageLoss * (period - 1) + Math.max(-change, 0)
    ) / period;
  }

  if (averageLoss === 0) return 100;

  const rs = averageGain / averageLoss;
  return 100 - (100 / (1 + rs));
}

function calculateATR(period = 14) {
  if (candles.length <= period) return null;

  const ranges = [];

  for (let i = 1; i < candles.length; i++) {
    const current = candles[i];
    const previous = candles[i - 1];

    ranges.push(Math.max(
      current.high - current.low,
      Math.abs(current.high - previous.close),
      Math.abs(current.low - previous.close)
    ));
  }

  const lastRanges = ranges.slice(-period);
  return lastRanges.reduce((a, b) => a + b, 0) / lastRanges.length;
}

function calculateMACD() {
  const fast = calculateEMA(12);
  const slow = calculateEMA(26);

  if (!fast.length || !slow.length) return null;

  const slowLast = slow[slow.length - 1];
  const fastMatch = fast.find(item => item.time === slowLast.time);

  if (!fastMatch) return null;

  return fastMatch.value - slowLast.value;
}

function updateIndicators() {
  if (!candles.length || !chart) return;

  smaSeries?.setData(showSMA ? calculateSMA(20) : []);
  emaSeries?.setData(showEMA ? calculateEMA(20) : []);

  const bb = calculateBollinger(20, 2);

  bbUpperSeries?.setData(showBB ? bb.upper : []);
  bbMiddleSeries?.setData(showBB ? bb.middle : []);
  bbLowerSeries?.setData(showBB ? bb.lower : []);

  volumeSeries?.applyOptions({ visible: showVolume });

  const rsi = calculateRSI();
  const atr = calculateATR();
  const macd = calculateMACD();
  const ema = calculateEMA(20);

  const rsiText = rsi === null ? "—" : rsi.toFixed(2);
  const atrText = atr === null ? "—" : formatPrice(atr);
  const macdText = macd === null ? "—" : macd.toFixed(4);
  const emaText = ema.length ? formatPrice(ema[ema.length - 1].value) : "—";

  setText("rsiValue", rsiText);
  setText("atrValue", atrText);
  setText("macdValue", macdText);
  setText("emaValue", emaText);

  setText("analyticsRSI", rsiText);
  setText("analyticsATR", atrText);
  setText("analyticsMACD", macdText);
  setText("analyticsEMA", emaText);
}

/* ================= CHART CONTROLS ================= */

function initializeControls() {
  document.querySelectorAll("[data-timeframe]").forEach(button => {
    if (button.dataset.ready === "true") return;
    button.dataset.ready = "true";

    button.addEventListener("click", () => {
      const interval = button.dataset.timeframe;
      if (!intervals.includes(interval)) return;

      currentInterval = interval;
      settings.interval = interval;

      document.querySelectorAll("[data-timeframe]").forEach(item => {
        item.classList.toggle("active", item === button);
      });

      saveSettings();
      loadChartData();
    });
  });

  const indicatorButtons = [
    ["smaButton", "sma"],
    ["emaButton", "ema"],
    ["bbButton", "bb"],
    ["volumeButton", "volume"]
  ];

  indicatorButtons.forEach(([id, key]) => {
    $(id)?.addEventListener("click", () => {
      if (key === "sma") showSMA = !showSMA;
      if (key === "ema") showEMA = !showEMA;
      if (key === "bb") showBB = !showBB;
      if (key === "volume") showVolume = !showVolume;

      updateControlStates();
      updateIndicators();
      saveSettings();
    });
  });

  document.querySelectorAll("[data-drawing]").forEach(button => {
    button.addEventListener("click", () => {
      activeDrawing = button.dataset.drawing;

      document.querySelectorAll("[data-drawing]").forEach(item => {
        item.classList.toggle("active", item === button);
      });

      setText(
        "drawingHint",
        activeDrawing === "horizontal"
          ? "Нажми на график, чтобы добавить горизонтальную линию."
          : "Режим курсора."
      );
    });
  });

  $("undoButton")?.addEventListener("click", () => {
    const line = drawingLines.pop();
    if (line && candleSeries) candleSeries.removePriceLine(line);
  });

  $("clearButton")?.addEventListener("click", () => {
    if (!candleSeries) return;
    drawingLines.forEach(line => candleSeries.removePriceLine(line));
    drawingLines = [];
  });

  $("marketSearch")?.addEventListener("input", renderCoins);

  $("refreshScanner")?.addEventListener("click", loadAllTickers);

  $("themeSelect")?.addEventListener("change", () => {
    settings.theme = $("themeSelect").value;
    applyTheme();
    saveSettings();
  });

  $("saveSettingsButton")?.addEventListener("click", () => {
    saveSettings();
    showNotice("settingsNotice", "Настройки сохранены.");
  });
}

function updateControlStates() {
  $("smaButton")?.classList.toggle("active", showSMA);
  $("emaButton")?.classList.toggle("active", showEMA);
  $("bbButton")?.classList.toggle("active", showBB);
  $("volumeButton")?.classList.toggle("active", showVolume);

  document.querySelectorAll("[data-timeframe]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.timeframe === currentInterval
    );
  });
}

function handleChartClick(param) {
  if (activeDrawing !== "horizontal" || !param.point || !candleSeries) return;

  const price = candleSeries.coordinateToPrice(param.point.y);
  if (!Number.isFinite(price)) return;

  const line = candleSeries.createPriceLine({
    price,
    color: "#f4c95d",
    lineWidth: 1,
    lineStyle: LightweightCharts.LineStyle.Dashed,
    axisLabelVisible: true,
    title: "RITEIL"
  });

  drawingLines.push(line);
}

/* ================= COIN LIST ================= */

function renderCoins() {
  const box = $("coinList");
  if (!box) return;

  const query = ($("marketSearch")?.value || "").trim().toLowerCase();

  const filtered = coins.filter(coin =>
    coin.name.toLowerCase().includes(query) ||
    coin.symbol.toLowerCase().includes(query)
  );

  box.innerHTML = filtered.map(coin => {
    const ticker = getTicker(coin.symbol);

    return `
      <div class="coin-item ${coin.symbol === currentCoin.symbol ? "selected" : ""}"
           data-symbol="${escapeHTML(coin.symbol)}">
        <span><b>${escapeHTML(coin.short)}</b> · ${escapeHTML(coin.name)}</span>
        <span>${ticker ? "$" + formatPrice(ticker.lastPrice) : "—"}</span>
      </div>
    `;
  }).join("");

  box.querySelectorAll("[data-symbol]").forEach(item => {
    item.addEventListener("click", () => {
      const coin = coins.find(entry => entry.symbol === item.dataset.symbol);
      if (!coin) return;

      currentCoin = coin;
      settings.symbol = coin.symbol;

      renderCoins();
      saveSettings();
      loadChartData();
    });
  });
}

/* ================= WATCHLIST ================= */

function renderWatchlist() {
  const body = $("watchlistTable");
  if (!body) return;

  const valid = watchlist.filter(symbol =>
    coins.some(coin => coin.symbol === symbol)
  );

  if (!valid.length) {
    body.innerHTML = `<tr><td colspan="4">Список избранного пуст.</td></tr>`;
    return;
  }

  body.innerHTML = valid.map(symbol => {
    const coin = coins.find(item => item.symbol === symbol);
    const ticker = getTicker(symbol);
    const change = ticker ? Number(ticker.priceChangePercent) : null;

    return `
      <tr>
        <td><b>${escapeHTML(coin.short)}</b> · ${escapeHTML(coin.name)}</td>
        <td>${ticker ? "$" + formatPrice(ticker.lastPrice) : "—"}</td>
        <td class="${change === null ? "" : change >= 0 ? "positive" : "negative"}">
          ${change === null ? "—" : formatPercent(change)}
        </td>
        <td>
          <button class="table-action" data-open="${escapeHTML(symbol)}">Открыть</button>
          <button class="table-action" data-remove="${escapeHTML(symbol)}">Удалить</button>
        </td>
      </tr>
    `;
  }).join("");

  body.querySelectorAll("[data-remove]").forEach(button => {
    button.addEventListener("click", () => {
      watchlist = watchlist.filter(symbol => symbol !== button.dataset.remove);
      saveSettings();
      renderWatchlist();
    });
  });

  body.querySelectorAll("[data-open]").forEach(button => {
    button.addEventListener("click", () => {
      const coin = coins.find(item => item.symbol === button.dataset.open);
      if (!coin) return;

      currentCoin = coin;
      settings.symbol = coin.symbol;
      showPage("charts");
      loadChartData();
    });
  });
}

function addToWatchlist(symbol) {
  if (!watchlist.includes(symbol)) {
    watchlist.push(symbol);
    saveSettings();
    renderWatchlist();
  }
}

/* ================= COMMUNITY CHAT ================= */

/*
  ВАЖНО:
  Для совместимости отправка проверяет несколько вариантов
  полей имени пользователя. Чтение использует select("*"),
  поэтому не требует заранее заданного имени столбца автора.
*/

function initializeChat() {
  const form = $("chatForm");
  if (!form || form.dataset.ready === "true") return;

  form.dataset.ready = "true";

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (sendingMessage) return;

    const input = $("chatInput");
    const button = $("chatSendButton");
    const message = input?.value.trim();

    if (!currentUser) {
      showNotice("chatNotice", "Сначала войди в аккаунт.", true);
      return;
    }

    if (!message) return;

    if (message.length > 1000) {
      showNotice("chatNotice", "Максимальная длина сообщения — 1000 символов.", true);
      return;
    }

    sendingMessage = true;
    button.disabled = true;
    showNotice("chatNotice", "Отправка сообщения…");

    try {
      await sendChatMessage(message);

      input.value = "";
      showNotice("chatNotice", "Сообщение отправлено.");
      await loadChat();
    } catch (error) {
      console.error("Chat send error:", error);
      showNotice("chatNotice", "Не удалось отправить: " + error.message, true);
    } finally {
      sendingMessage = false;
      button.disabled = false;
      input.focus();
    }
  });

  if (!chatChannel && supabaseClient) {
    chatChannel = supabaseClient
      .channel("riteil-community-v9")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_messages"
        },
        () => loadChat()
      )
      .subscribe(status => {
        setText(
          "chatConnectionStatus",
          status === "SUBSCRIBED" ? "Live · подключено" : "Подключение…"
        );
      });
  }
}

async function sendChatMessage(message) {
  const author = getDisplayName();
  const email = currentUser.email || "";

  const payloads = [
    {
      user_id: currentUser.id,
      user_email: email,
      message
    },
    {
      user_id: currentUser.id,
      username: author.slice(0, 40),
      message
    },
    {
      user_id: currentUser.id,
      message
    }
  ];

  let lastError = null;

  for (const payload of payloads) {
    const { error } = await supabaseClient
      .from("chat_messages")
      .insert(payload);

    if (!error) return true;

    lastError = error;
    console.warn("Chat insert variant failed:", error);
  }

  throw lastError || new Error("Не удалось записать сообщение в базу.");
}

async function loadChat() {
  const box = $("chatMessages");
  if (!box || !currentUser) return;

  try {
    const { data, error } = await supabaseClient
      .from("chat_messages")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(100);

    if (error) throw error;

    if (!Array.isArray(data) || data.length === 0) {
      box.innerHTML = `
        <div class="chat-placeholder">
          <h3>Добро пожаловать в RITEIL Community</h3>
          <p>Сообщений пока нет. Начни обсуждение.</p>
        </div>
      `;
      return;
    }

    box.innerHTML = data.map(item => {
      const author =
        item.user_email ||
        item.username ||
        item.display_name ||
        (item.user_id === currentUser.id ? getDisplayName() : "Участник");

      const own = item.user_id === currentUser.id;
      const date = item.created_at
        ? new Date(item.created_at).toLocaleString()
        : "";

      return `
        <div class="chat-message ${own ? "own" : ""}">
          <div class="chat-meta">
            <b>${escapeHTML(author)}</b>
            <span>${escapeHTML(date)}</span>
          </div>
          <div class="chat-text">${escapeHTML(item.message || "")}</div>
        </div>
      `;
    }).join("");

    box.scrollTop = box.scrollHeight;
  } catch (error) {
    console.error("Chat load error:", error);
    box.innerHTML = `
      <div class="chat-placeholder">
        <b>Не удалось загрузить сообщения.</b>
        <p>${escapeHTML(error.message)}</p>
      </div>
    `;
    setText("chatConnectionStatus", "Ошибка загрузки");
  }
}

async function stopChat() {
  if (!chatChannel || !supabaseClient) return;

  try {
    await supabaseClient.removeChannel(chatChannel);
  } catch (error) {
    console.warn("Chat disconnect:", error);
  }

  chatChannel = null;
}

/* ================= AUTO REFRESH ================= */

function startMarketRefresh() {
  stopMarketRefresh();

  marketTimer = setInterval(() => {
    if (!currentUser) return;

    loadAllTickers();

    if (chart && document.querySelector("#page-charts")?.classList.contains("active")) {
      loadLatestCandle();
    }
  }, 15000);
}

function stopMarketRefresh() {
  if (marketTimer) {
    clearInterval(marketTimer);
    marketTimer = null;
  }
}

async function loadLatestCandle() {
  if (!chart || !candleSeries) return;

  try {
    const params = new URLSearchParams({
      symbol: currentCoin.symbol,
      interval: currentInterval,
      limit: "2"
    });

    const data = await apiRequest(`/klines?${params.toString()}`);

    if (!Array.isArray(data) || !data.length) return;

    const item = data[data.length - 1];

    const candle = {
      time: Math.floor(Number(item[0]) / 1000),
      open: Number(item[1]),
      high: Number(item[2]),
      low: Number(item[3]),
      close: Number(item[4]),
      volume: Number(item[5])
    };

    candleSeries.update(candle);

    volumeSeries.update({
      time: candle.time,
      value: candle.volume,
      color: candle.close >= candle.open
        ? "rgba(32,201,151,.45)"
        : "rgba(240,108,118,.45)"
    });

    if (candles.length && candles[candles.length - 1].time === candle.time) {
      candles[candles.length - 1] = candle;
    } else {
      candles.push(candle);
    }

    updateIndicators();
    updateInformation();
  } catch (error) {
    console.warn("Latest candle refresh:", error);
  }
}

/* ================= INITIALIZE ================= */

document.addEventListener("DOMContentLoaded", startApplication);
