"use strict";

/* =========================================================
   RITEIL TRADING V9.0
   READ-ONLY MARKET INTELLIGENCE TERMINAL
   ========================================================= */

/* ---------------- CONFIGURATION ---------------- */

const SUPABASE_URL = "https://avnbuowbqnezslwercvo.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_bCy1Ze8u_PjeaYabAUvRPQ_zvT1v-YP";

const BINANCE_API = "https://data-api.binance.vision/api/v3";

const MARKET_SYMBOLS = [
  "BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT",
  "XRPUSDT", "ADAUSDT", "DOGEUSDT", "TRXUSDT",
  "AVAXUSDT", "LINKUSDT", "DOTUSDT", "LTCUSDT"
];

const DEFAULT_WATCHLIST = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"];

const $ = (id) => document.getElementById(id);

let supabaseClient = null;
let currentUser = null;
let chart = null;
let candleSeries = null;
let volumeSeries = null;
let smaSeries = null;
let emaSeries = null;
let bbUpperSeries = null;
let bbMiddleSeries = null;
let bbLowerSeries = null;

let currentSymbol = "BTCUSDT";
let currentInterval = "1h";
let currentKlines = [];
let marketCache = {};
let watchlist = [];
let chatChannel = null;
let resizeObserver = null;
let chartInitialized = false;

let indicators = {
  sma: false,
  ema: false,
  bb: false,
  volume: true
};

let userSettings = {
  theme: "dark"
};

const INTERVALS = {
  "1h": "1h",
  "4h": "4h",
  "1d": "1d",
  "1w": "1w"
};

/* ---------------- HELPERS ---------------- */

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function setMessage(id, value, isError = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = value;
  element.classList.toggle("negative", isError);
}

function formatPrice(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: number < 1 ? 4 : 2,
    maximumFractionDigits: number < 1 ? 6 : 2
  }).format(number);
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

  if (Number(value) > 0) {
    element.classList.add("positive");
  } else if (Number(value) < 0) {
    element.classList.add("negative");
  }
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

async function fetchJSON(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return response.json();
}

function addActivity(message) {
  const container = $("dashboardActivity");
  if (!container) return;

  const item = document.createElement("div");
  item.className = "activity-item";
  item.textContent = `${new Date().toLocaleTimeString()} — ${message}`;

  container.prepend(item);

  while (container.children.length > 6) {
    container.lastElementChild.remove();
  }
}

function setConnection(online, message) {
  const dot = $("connectionDot");

  if (dot) {
    dot.classList.toggle("online", online);
    dot.classList.toggle("offline", !online);
  }

  setText("connectionStatus", message);
}

/* ---------------- SUPABASE ---------------- */

function initializeSupabase() {
  if (!window.supabase || !window.supabase.createClient) {
    throw new Error("Библиотека Supabase не загрузилась.");
  }

  if (
    !SUPABASE_URL ||
    !SUPABASE_PUBLISHABLE_KEY ||
    SUPABASE_PUBLISHABLE_KEY.includes("ВСТАВЬ")
  ) {
    throw new Error("Проверь настройки Supabase в script.js.");
  }

  supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
  );
}

async function startApplication() {
  try {
    initializeSupabase();

    const { data, error } = await supabaseClient.auth.getSession();

    if (error) throw error;

    if (data.session && data.session.user) {
      await openApplication(data.session.user);
    } else {
      showAuthScreen();
    }

    supabaseClient.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_IN" && session && session.user) {
        await openApplication(session.user);
      }

      if (event === "SIGNED_OUT") {
        currentUser = null;
        closeChatRealtime();
        showAuthScreen();
      }
    });

  } catch (error) {
    console.error("Startup error:", error);
    showAuthScreen();
    setMessage("authMessage", error.message, true);
  }
}

function showAuthScreen() {
  $("authScreen")?.classList.remove("hidden");
  $("appShell")?.classList.add("hidden");
}

async function openApplication(user) {
  currentUser = user;

  $("authScreen")?.classList.add("hidden");
  $("appShell")?.classList.remove("hidden");

  setText("userEmail", user.email || "Пользователь");
  setText("profileEmail", user.email || "—");

  await loadUserSettings();
  applyTheme();

  watchlist = loadWatchlist();

  initializeNavigation();
  initializeChart();

  setConnection(true, "Подключено");

  await refreshMarket();
  await loadChart();

  initializeChat();
  addActivity("Пользователь вошёл в систему");

  showPage("dashboard");
}

async function loginWithGoogle() {
  if (!supabaseClient) {
    setMessage("authMessage", "Supabase пока не подключён.", true);
    return;
  }

  const button = $("googleLoginButton");
  if (button) button.disabled = true;

  setMessage("authMessage", "Переход к Google...");

  try {
    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin + window.location.pathname
      }
    });

    if (error) throw error;

  } catch (error) {
    console.error("Google login error:", error);
    setMessage("authMessage", error.message, true);

    if (button) button.disabled = false;
  }
}

async function logout() {
  if (!supabaseClient) return;

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    console.error("Logout error:", error);
    alert("Не удалось выйти: " + error.message);
  }
}

/* ---------------- NAVIGATION ---------------- */

function initializeNavigation() {
  document.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      showPage(button.dataset.page);
    });
  });
}

function showPage(pageName) {
  document.querySelectorAll(".page").forEach((page) => {
    page.classList.remove("active");
  });

  document.querySelectorAll(".nav-item[data-page]").forEach((button) => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageName
    );
  });

  const page = $(`page-${pageName}`);

  if (page) {
    page.classList.add("active");
  }

  if (pageName === "charts") {
    setTimeout(() => {
      resizeChart();
      if (!currentKlines.length) loadChart();
    }, 50);
  }

  if (pageName === "watchlist") {
    renderWatchlist();
  }

  if (pageName === "chat") {
    loadChatMessages();
  }
}

/* ---------------- MARKET DATA ---------------- */

async function getTicker(symbol) {
  return fetchJSON(
    `${BINANCE_API}/ticker/24hr?symbol=${encodeURIComponent(symbol)}`
  );
}

async function refreshMarket() {
  setConnection(true, "Загрузка рынка...");

  try {
    const results = await Promise.all(
      MARKET_SYMBOLS.map(async (symbol) => {
        try {
          const ticker = await getTicker(symbol);
          marketCache[symbol] = ticker;
          return ticker;
        } catch (error) {
          console.warn(`Ticker error ${symbol}:`, error);
          return null;
        }
      })
    );

    const valid = results.filter(Boolean);

    if (!valid.length) {
      throw new Error("Не удалось получить данные Binance.");
    }

    renderDashboard(valid);
    renderScanner(valid);
    renderWatchlist();

    setConnection(true, "Рынок подключён");
    addActivity("Рыночные данные обновлены");

  } catch (error) {
    console.error("Market refresh error:", error);
    setConnection(false, "Ошибка рынка");
    addActivity("Не удалось обновить рыночные данные");
  }
}

function renderDashboard(tickers) {
  const mainAssets = {
    BTCUSDT: ["dashBTC", "dashBTCChange"],
    ETHUSDT: ["dashETH", "dashETHChange"],
    BNBUSDT: ["dashBNB", "dashBNBChange"],
    SOLUSDT: ["dashSOL", "dashSOLChange"]
  };

  Object.entries(mainAssets).forEach(([symbol, ids]) => {
    const ticker = marketCache[symbol];
    if (!ticker) return;

    setText(ids[0], `$${formatPrice(ticker.lastPrice)}`);
    setText(ids[1], formatPercent(ticker.priceChangePercent));

    setChangeClass($(ids[1]), ticker.priceChangePercent);
  });

  const tbody = $("dashboardMarkets");
  if (!tbody) return;

  tbody.replaceChildren();

  tickers.slice(0, 8).forEach((ticker) => {
    const row = document.createElement("tr");

    const symbol = ticker.symbol.replace("USDT", "");

    row.innerHTML = `
      <td class="asset-cell">${escapeHTML(symbol)}</td>
      <td>$${formatPrice(ticker.lastPrice)}</td>
      <td class="${Number(ticker.priceChangePercent) >= 0 ? "positive" : "negative"}">
        ${formatPercent(ticker.priceChangePercent)}
      </td>
      <td>$${formatCompact(ticker.quoteVolume)}</td>
    `;

    tbody.appendChild(row);
  });
}

function renderScanner(tickers) {
  const tbody = $("scannerTable");
  if (!tbody) return;

  tbody.replaceChildren();

  const sorted = [...tickers].sort(
    (a, b) => Number(b.priceChangePercent) - Number(a.priceChangePercent)
  );

  sorted.forEach((ticker) => {
    const row = document.createElement("tr");
    const symbol = ticker.symbol.replace("USDT", "");

    row.innerHTML = `
      <td class="asset-cell">${escapeHTML(symbol)}</td>
      <td>$${formatPrice(ticker.lastPrice)}</td>
      <td class="${Number(ticker.priceChangePercent) >= 0 ? "positive" : "negative"}">
        ${formatPercent(ticker.priceChangePercent)}
      </td>
      <td>$${formatPrice(ticker.highPrice)}</td>
      <td>$${formatPrice(ticker.lowPrice)}</td>
      <td>$${formatCompact(ticker.quoteVolume)}</td>
    `;

    tbody.appendChild(row);
  });
}

/* ---------------- CHART ---------------- */

function initializeChart() {
  if (chartInitialized || !window.LightweightCharts) return;

  const container = $("chart");
  if (!container) return;

  chart = LightweightCharts.createChart(container, {
    width: Math.max(container.clientWidth, 300),
    height: 410,
    layout: {
      background: { color: "#0e1725" },
      textColor: "#9aabc0"
    },
    grid: {
      vertLines: { color: "#1b2a3d" },
      horzLines: { color: "#1b2a3d" }
    },
    crosshair: {
      mode: LightweightCharts.CrosshairMode.Normal
    },
    rightPriceScale: {
      borderColor: "#30445d"
    },
    timeScale: {
      borderColor: "#30445d",
      timeVisible: true,
      secondsVisible: false
    },
    localization: {
      priceFormatter: (price) => formatPrice(price)
    }
  });

  candleSeries = chart.addCandlestickSeries({
    upColor: "#20c997",
    downColor: "#ff647c",
    borderUpColor: "#20c997",
    borderDownColor: "#ff647c",
    wickUpColor: "#20c997",
    wickDownColor: "#ff647c"
  });

  volumeSeries = chart.addHistogramSeries({
    priceFormat: { type: "volume" },
    priceScaleId: "",
    scaleMargins: {
      top: 0.82,
      bottom: 0
    }
  });

  smaSeries = chart.addLineSeries({
    color: "#f5c451",
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: false
  });

  emaSeries = chart.addLineSeries({
    color: "#4f8cff",
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: false
  });

  bbUpperSeries = chart.addLineSeries({
    color: "rgba(170, 130, 255, .8)",
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: false
  });

  bbMiddleSeries = chart.addLineSeries({
    color: "rgba(170, 130, 255, .55)",
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: false
  });

  bbLowerSeries = chart.addLineSeries({
    color: "rgba(170, 130, 255, .8)",
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: false
  });

  resizeObserver = new ResizeObserver(() => resizeChart());
  resizeObserver.observe(container);

  chartInitialized = true;
}

function resizeChart() {
  if (!chart || !$("chart")) return;

  const width = $("chart").clientWidth;

  if (width > 0) {
    chart.applyOptions({ width });
  }
}

async function loadChart() {
  if (!chart) initializeChart();
  if (!chart || !candleSeries) return;

  setText("chartStatus", `Загрузка ${currentSymbol}...`);
  setText("chartError", "");

  try {
    const interval = INTERVALS[currentInterval] || "1h";

    const data = await fetchJSON(
      `${BINANCE_API}/klines?symbol=${currentSymbol}&interval=${interval}&limit=300`
    );

    if (!Array.isArray(data) || !data.length) {
      throw new Error("Binance не вернул исторические данные.");
    }

    currentKlines = data.map((item) => ({
      time: Math.floor(Number(item[0]) / 1000),
      open: Number(item[1]),
      high: Number(item[2]),
      low: Number(item[3]),
      close: Number(item[4]),
      volume: Number(item[5])
    }));

    const candles = currentKlines.map((item) => ({
      time: item.time,
      open: item.open,
      high: item.high,
      low: item.low,
      close: item.close
    }));

    const volumes = currentKlines.map((item) => ({
      time: item.time,
      value: item.volume,
      color: item.close >= item.open
        ? "rgba(32, 201, 151, .45)"
        : "rgba(255, 100, 124, .45)"
    }));

    candleSeries.setData(candles);
    volumeSeries.setData(volumes);

    updateChartHeader();
    calculateIndicators();

    chart.timeScale().fitContent();
    resizeChart();

    setText("chartStatus", `${currentSymbol} · ${interval} · ${candles.length} свечей`);
    addActivity(`Загружен график ${currentSymbol}`);

  } catch (error) {
    console.error("Chart error:", error);
    setText("chartStatus", "Ошибка загрузки графика");
    setText("chartError", error.message);
  }
}

function updateChartHeader() {
  const last = currentKlines[currentKlines.length - 1];
  if (!last) return;

  const previous = currentKlines[currentKlines.length - 2];
  const change = previous
    ? ((last.close - previous.close) / previous.close) * 100
    : 0;

  setText("assetName", currentSymbol.replace("USDT", ""));
  setText("assetSymbol", currentSymbol);
  setText("currentPrice", `$${formatPrice(last.close)}`);
  setText("priceChange", formatPercent(change));

  setChangeClass($("priceChange"), change);

  setText("openPrice", `$${formatPrice(last.open)}`);
  setText("highPrice", `$${formatPrice(last.high)}`);
  setText("lowPrice", `$${formatPrice(last.low)}`);
  setText("volume", formatCompact(last.volume));
}

/* ---------------- INDICATORS ---------------- */

function simpleMovingAverage(values, period) {
  const result = [];

  for (let i = period - 1; i < values.length; i++) {
    const slice = values.slice(i - period + 1, i + 1);
    const average = slice.reduce((sum, value) => sum + value, 0) / period;

    result.push({ index: i, value: average });
  }

  return result;
}

function exponentialMovingAverage(values, period) {
  if (values.length < period) return [];

  const result = [];
  const multiplier = 2 / (period + 1);

  let previous = values
    .slice(0, period)
    .reduce((sum, value) => sum + value, 0) / period;

  result.push({ index: period - 1, value: previous });

  for (let i = period; i < values.length; i++) {
    previous = (values[i] - previous) * multiplier + previous;
    result.push({ index: i, value: previous });
  }

  return result;
}

function calculateRSI(values, period = 14) {
  if (values.length <= period) return null;

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const difference = values[i] - values[i - 1];

    if (difference > 0) gains += difference;
    else losses += Math.abs(difference);
  }

  let averageGain = gains / period;
  let averageLoss = losses / period;

  for (let i = period + 1; i < values.length; i++) {
    const difference = values[i] - values[i - 1];
    const gain = Math.max(difference, 0);
    const loss = Math.max(-difference, 0);

    averageGain = (averageGain * (period - 1) + gain) / period;
    averageLoss = (averageLoss * (period - 1) + loss) / period;
  }

  if (averageGain === 0 && averageLoss === 0) return 50;
  if (averageLoss === 0) return 100;

  const relativeStrength = averageGain / averageLoss;
  return 100 - (100 / (1 + relativeStrength));
}

function calculateATR(candles, period = 14) {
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

  const recent = ranges.slice(-period);
  return recent.reduce((sum, value) => sum + value, 0) / recent.length;
}

function calculateMACD(values) {
  const fast = exponentialMovingAverage(values, 12);
  const slow = exponentialMovingAverage(values, 26);

  if (!fast.length || !slow.length) return null;

  const fastMap = new Map(fast.map((item) => [item.index, item.value]));
  const macdValues = [];

  slow.forEach((item) => {
    if (fastMap.has(item.index)) {
      macdValues.push(item.value - fastMap.get(item.index));
    }
  });

  return macdValues.length
    ? macdValues[macdValues.length - 1]
    : null;
}

function calculateIndicators() {
  if (!currentKlines.length) return;

  const closes = currentKlines.map((item) => item.close);
  const times = currentKlines.map((item) => item.time);

  const sma = simpleMovingAverage(closes, 20);
  const ema = exponentialMovingAverage(closes, 20);

  smaSeries.setData(sma.map((item) => ({
    time: times[item.index],
    value: item.value
  })));

  emaSeries.setData(ema.map((item) => ({
    time: times[item.index],
    value: item.value
  })));

  const period = 20;
  const upper = [];
  const middle = [];
  const lower = [];

  for (let i = period - 1; i < closes.length; i++) {
    const values = closes.slice(i - period + 1, i + 1);
    const mean = values.reduce((sum, value) => sum + value, 0) / period;

    const variance = values.reduce(
      (sum, value) => sum + Math.pow(value - mean, 2),
      0
    ) / period;

    const deviation = Math.sqrt(variance);

    middle.push({ time: times[i], value: mean });
    upper.push({ time: times[i], value: mean + 2 * deviation });
    lower.push({ time: times[i], value: mean - 2 * deviation });
  }

  bbUpperSeries.setData(upper);
  bbMiddleSeries.setData(middle);
  bbLowerSeries.setData(lower);

  applyIndicatorVisibility();

  const rsi = calculateRSI(closes);
  const atr = calculateATR(currentKlines);
  const macd = calculateMACD(closes);
  const lastEMA = ema.length ? ema[ema.length - 1].value : null;

  setText("rsiValue", rsi === null ? "—" : rsi.toFixed(2));
  setText("macdValue", macd === null ? "—" : formatPrice(macd));
  setText("atrValue", atr === null ? "—" : formatPrice(atr));
  setText("emaValue", lastEMA === null ? "—" : formatPrice(lastEMA));

  setText("analyticsRSI", rsi === null ? "—" : rsi.toFixed(2));
  setText("analyticsATR", atr === null ? "—" : formatPrice(atr));
  setText("analyticsMACD", macd === null ? "—" : formatPrice(macd));
  setText("analyticsEMA", lastEMA === null ? "—" : formatPrice(lastEMA));
}

function applyIndicatorVisibility() {
  if (!chart) return;

  smaSeries.applyOptions({ visible: indicators.sma });
  emaSeries.applyOptions({ visible: indicators.ema });

  bbUpperSeries.applyOptions({ visible: indicators.bb });
  bbMiddleSeries.applyOptions({ visible: indicators.bb });
  bbLowerSeries.applyOptions({ visible: indicators.bb });

  volumeSeries.applyOptions({ visible: indicators.volume });
}

/* ---------------- WATCHLIST ---------------- */

function loadWatchlist() {
  try {
    const stored = JSON.parse(localStorage.getItem("riteil_watchlist") || "null");

    if (Array.isArray(stored)) {
      return stored.filter((symbol) => /^[A-Z0-9]{2,20}USDT$/.test(symbol));
    }
  } catch (error) {
    console.warn("Watchlist read error:", error);
  }

  return [...DEFAULT_WATCHLIST];
}

function saveWatchlist() {
  localStorage.setItem("riteil_watchlist", JSON.stringify(watchlist));
}

function addToWatchlist(symbol) {
  const normalized = symbol.trim().toUpperCase().replace(/\s/g, "");

  if (!/^[A-Z0-9]{2,20}USDT$/.test(normalized)) {
    alert("Введи символ в формате BTCUSDT.");
    return;
  }

  if (watchlist.includes(normalized)) {
    alert("Этот актив уже есть в избранном.");
    return;
  }

  watchlist.push(normalized);
  saveWatchlist();
  renderWatchlist();

  if (!marketCache[normalized]) {
    getTicker(normalized)
      .then((ticker) => {
        marketCache[normalized] = ticker;
        renderWatchlist();
      })
      .catch(() => {
        addActivity(`Не удалось получить данные ${normalized}`);
      });
  }
}

function removeFromWatchlist(symbol) {
  watchlist = watchlist.filter((item) => item !== symbol);
  saveWatchlist();
  renderWatchlist();
}

async function renderWatchlist() {
  const tbody = $("watchlistTable");
  if (!tbody) return;

  tbody.replaceChildren();

  if (!watchlist.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">Список пуст.</td></tr>';
    return;
  }

  for (const symbol of watchlist) {
    let ticker = marketCache[symbol];

    if (!ticker) {
      try {
        ticker = await getTicker(symbol);
        marketCache[symbol] = ticker;
      } catch (error) {
        console.warn("Watchlist ticker error:", symbol, error);
      }
    }

    const row = document.createElement("tr");
    const name = symbol.replace("USDT", "");

    if (!ticker) {
      row.innerHTML = `
        <td class="asset-cell">${escapeHTML(name)}</td>
        <td>Нет данных</td>
        <td>—</td>
        <td><button class="tool-button danger" data-remove="${escapeHTML(symbol)}">Удалить</button></td>
      `;
    } else {
      row.innerHTML = `
        <td class="asset-cell">${escapeHTML(name)}</td>
        <td>$${formatPrice(ticker.lastPrice)}</td>
        <td class="${Number(ticker.priceChangePercent) >= 0 ? "positive" : "negative"}">
          ${formatPercent(ticker.priceChangePercent)}
        </td>
        <td><button class="tool-button danger" data-remove="${escapeHTML(symbol)}">Удалить</button></td>
      `;
    }

    tbody.appendChild(row);
  }

  tbody.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      removeFromWatchlist(button.dataset.remove);
    });
  });
}

/* ---------------- CHAT ---------------- */

function closeChatRealtime() {
  if (chatChannel && supabaseClient) {
    supabaseClient.removeChannel(chatChannel);
  }

  chatChannel = null;
}

function initializeChat() {
  if (!supabaseClient || !currentUser) return;

  closeChatRealtime();

  chatChannel = supabaseClient
    .channel("riteil-chat-live")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "chat_messages"
      },
      (payload) => {
        renderChatMessage(payload.new);
      }
    )
    .subscribe((status) => {
      setText(
        "chatConnectionStatus",
        status === "SUBSCRIBED" ? "LIVE CHAT" : "Подключение..."
      );
    });

  loadChatMessages();
}

async function loadChatMessages() {
  if (!supabaseClient) return;

  const container = $("chatMessages");
  if (!container) return;

  try {
    const { data, error } = await supabaseClient
      .from("chat_messages")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(100);

    if (error) throw error;

    container.replaceChildren();

    if (!data || !data.length) {
      container.innerHTML = '<div class="empty-cell">Пока нет сообщений. Начни общение!</div>';
      return;
    }

    data.forEach(renderChatMessage);
    container.scrollTop = container.scrollHeight;

    setMessage("chatNotice", "");

  } catch (error) {
    console.error("Chat load error:", error);
    setMessage(
      "chatNotice",
      "Не удалось загрузить чат. Проверь таблицу chat_messages и её RLS-политики.",
      true
    );
  }
}

function renderChatMessage(message) {
  const container = $("chatMessages");
  if (!container || !message) return;

  if (container.querySelector(".empty-cell")) {
    container.replaceChildren();
  }

  if (message.id && container.querySelector(`[data-message-id="${CSS.escape(String(message.id))}"]`)) {
    return;
  }

  const item = document.createElement("article");
  item.className = "chat-message";

  if (currentUser && message.user_id === currentUser.id) {
    item.classList.add("mine");
  }

  if (message.id !== undefined && message.id !== null) {
    item.dataset.messageId = String(message.id);
  }

  const author = document.createElement("span");
  author.className = "chat-author";
  author.textContent = message.user_email || "Пользователь";

  const body = document.createElement("p");
  body.textContent = message.message || "";

  const time = document.createElement("span");
  time.className = "chat-time";

  const date = message.created_at ? new Date(message.created_at) : new Date();
  time.textContent = date.toLocaleString();

  item.append(author, body, time);
  container.appendChild(item);

  container.scrollTop = container.scrollHeight;
}

async function sendChatMessage(event) {
  event.preventDefault();

  if (!supabaseClient || !currentUser) return;

  const input = $("chatInput");
  const button = $("chatSendButton");
  const message = input?.value.trim();

  if (!message) return;

  if (message.length > 500) {
    setMessage("chatNotice", "Максимальная длина сообщения — 500 символов.", true);
    return;
  }

  if (button) button.disabled = true;

  try {
    const { error } = await supabaseClient
      .from("chat_messages")
      .insert({
        user_id: currentUser.id,
        user_email: currentUser.email || "Пользователь",
        message
      });

    if (error) throw error;

    input.value = "";
    setMessage("chatNotice", "");

  } catch (error) {
    console.error("Chat send error:", error);
    setMessage("chatNotice", "Не удалось отправить сообщение: " + error.message, true);
  } finally {
    if (button) button.disabled = false;
  }
}

/* ---------------- USER SETTINGS ---------------- */

async function loadUserSettings() {
  if (!supabaseClient || !currentUser) return;

  try {
    const { data, error } = await supabaseClient
      .from("user_data")
      .select("settings")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (error) throw error;

    if (data && data.settings && typeof data.settings === "object") {
      userSettings = {
        ...userSettings,
        ...data.settings
      };
    }

  } catch (error) {
    console.warn("Settings load error:", error);
  }

  const localTheme = localStorage.getItem("riteil_theme");

  if (localTheme === "dark" || localTheme === "light") {
    userSettings.theme = localTheme;
  }

  if ($("themeSelect")) {
    $("themeSelect").value = userSettings.theme;
  }
}

async function saveUserSettings() {
  const selectedTheme = $("themeSelect")?.value || "dark";

  userSettings.theme = selectedTheme;
  localStorage.setItem("riteil_theme", selectedTheme);
  applyTheme();

  if (!supabaseClient || !currentUser) {
    setMessage("saveStatus", "Настройки сохранены на этом устройстве.");
    return;
  }

  try {
    const { error } = await supabaseClient
      .from("user_data")
      .upsert({
        id: currentUser.id,
        settings: userSettings
      }, {
        onConflict: "id"
      });

    if (error) throw error;

    setMessage("saveStatus", "Настройки сохранены.");

  } catch (error) {
    console.error("Settings save error:", error);
    setMessage(
      "saveStatus",
      "Тема сохранена на устройстве, но облачное сохранение недоступно.",
      true
    );
  }
}

function applyTheme() {
  document.body.classList.toggle(
    "light-theme",
    userSettings.theme === "light"
  );

  if (chart) {
    const light = userSettings.theme === "light";

    chart.applyOptions({
      layout: {
        background: { color: light ? "#ffffff" : "#0e1725" },
        textColor: light ? "#5c6b80" : "#9aabc0"
      },
      grid: {
        vertLines: { color: light ? "#e7edf5" : "#1b2a3d" },
        horzLines: { color: light ? "#e7edf5" : "#1b2a3d" }
      },
      rightPriceScale: {
        borderColor: light ? "#dce3ed" : "#30445d"
      },
      timeScale: {
        borderColor: light ? "#dce3ed" : "#30445d"
      }
    });
  }
}

/* ---------------- EVENT LISTENERS ---------------- */

function initializeEvents() {
  $("googleLoginButton")?.addEventListener("click", loginWithGoogle);
  $("logoutButton")?.addEventListener("click", logout);

  $("refreshMarket")?.addEventListener("click", refreshMarket);
  $("refreshScanner")?.addEventListener("click", refreshMarket);

  $("addWatchlistButton")?.addEventListener("click", () => {
    const input = $("marketSearch");
    if (!input) return;

    addToWatchlist(input.value);
    input.value = "";
  });

  $("marketSearch")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      $("addWatchlistButton")?.click();
    }
  });

  $("saveSettingsButton")?.addEventListener("click", saveUserSettings);

  $("themeSelect")?.addEventListener("change", () => {
    userSettings.theme = $("themeSelect").value;
    applyTheme();
  });

  $("chatForm")?.addEventListener("submit", sendChatMessage);

  document.querySelectorAll("[data-timeframe]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-timeframe]").forEach((item) => {
        item.classList.remove("active");
      });

      button.classList.add("active");
      currentInterval = button.dataset.timeframe;
      loadChart();
    });
  });

  $("smaButton")?.addEventListener("click", () => {
    indicators.sma = !indicators.sma;
    $("smaButton").classList.toggle("active", indicators.sma);
    applyIndicatorVisibility();
  });

  $("emaButton")?.addEventListener("click", () => {
    indicators.ema = !indicators.ema;
    $("emaButton").classList.toggle("active", indicators.ema);
    applyIndicatorVisibility();
  });

  $("bbButton")?.addEventListener("click", () => {
    indicators.bb = !indicators.bb;
    $("bbButton").classList.toggle("active", indicators.bb);
    applyIndicatorVisibility();
  });

  $("volumeButton")?.addEventListener("click", () => {
    indicators.volume = !indicators.volume;
    $("volumeButton").classList.toggle("active", indicators.volume);
    applyIndicatorVisibility();
  });

  document.querySelectorAll("[data-drawing]").forEach((button) => {
    button.addEventListener("click", () => {
      const type = button.dataset.drawing;

      document.querySelectorAll("[data-drawing]").forEach((item) => {
        item.classList.remove("active");
      });

      button.classList.add("active");

      const messages = {
        cursor: "Выбран режим курсора.",
        horizontal: "Режим горизонтальной линии: интерактивное рисование пока не включено.",
        trend: "Режим линии тренда: интерактивное рисование пока не включено."
      };

      setText("drawingHint", messages[type] || "Инструмент выбран.");
    });
  });

  $("clearButton")?.addEventListener("click", () => {
    setText(
      "drawingHint",
      "На графике нет сохранённых пользовательских рисунков."
    );
  });
}

/* ---------------- START ---------------- */

document.addEventListener("DOMContentLoaded", () => {
  initializeEvents();
  startApplication();
});
