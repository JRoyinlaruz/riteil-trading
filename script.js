
"use strict";

/* =====================================================
   RITEIL TRADING V8.0
   MARKET INTELLIGENCE TERMINAL
   SUPABASE + GOOGLE AUTH + COMMUNITY CHAT
   EDUCATIONAL / READ-ONLY MARKET DATA
   ===================================================== */

/* ================= CONFIGURATION ================= */

const BINANCE_API = "https://data-api.binance.vision/api/v3";
const SUPABASE_URL = "https://avnbuowbqnezslwercvo.supabase.co";
const SUPABASE_KEY = "sb_publishable_bCy1Ze8u_PjeaYabAUvRPQ_zvT1v-YP";

const supabaseClient = window.supabase.createClient(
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

/* ================= HELPERS ================= */

const $ = id => document.getElementById(id);

function setText(id, value) {
    const el = $(id);
    if (el) el.textContent = value;
}

function showMessage(id, value) {
    const el = $(id);
    if (el) el.textContent = value;
}

function formatPrice(value) {
    return Number(value).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 6
    });
}

function formatVolume(value) {
    return Number(value).toLocaleString("en-US", {
        maximumFractionDigits: 2
    });
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function setNotice(id, message, isError = false) {
    const el = $(id);
    if (!el) return;

    el.textContent = message;
    el.classList.toggle("error", isError);
}

/* ================= STATE ================= */

const coins = [
    { symbol: "BTCUSDT", name: "Bitcoin", short: "BTC" },
    { symbol: "ETHUSDT", name: "Ethereum", short: "ETH" },
    { symbol: "BNBUSDT", name: "BNB", short: "BNB" },
    { symbol: "SOLUSDT", name: "Solana", short: "SOL" },
    { symbol: "XRPUSDT", name: "XRP", short: "XRP" },
    { symbol: "ADAUSDT", name: "Cardano", short: "ADA" },
    { symbol: "DOGEUSDT", name: "Dogecoin", short: "DOGE" },
    { symbol: "AVAXUSDT", name: "Avalanche", short: "AVAX" },
    { symbol: "LINKUSDT", name: "Chainlink", short: "LINK" },
    { symbol: "DOTUSDT", name: "Polkadot", short: "DOT" }
];

let currentCoin = coins[0];
let currentInterval = "15m";
let currentUser = null;

let candles = [];
let tickerData = [];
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

let refreshTimer = null;
let tickerTimer = null;
let chatChannel = null;

let drawings = [];
let drawingSeries = [];
let activeTool = "cursor";
let drawingStart = null;

let cloudLoaded = false;
let openingApplication = false;
let applicationStarted = false;
let cloudSaveQueue = Promise.resolve();

let cloudData = {
    drawings: {},
    settings: {}
};

/* ================= ELEMENTS ================= */

const authScreen = $("authScreen");
const appShell = $("appShell");
const authMessage = $("authMessage");
const googleLoginButton = $("googleLoginButton");
const chartElement = $("chart");

/* ================= DISPLAY ================= */

function showAuth() {
    if (authScreen) authScreen.style.display = "";
    if (appShell) appShell.style.display = "none";
}

function showApplication() {
    if (authScreen) authScreen.style.display = "none";
    if (appShell) appShell.style.display = "block";
}

/* ================= GOOGLE LOGIN ================= */

if (googleLoginButton) {
    googleLoginButton.addEventListener("click", async () => {
        googleLoginButton.disabled = true;
        showMessage("authMessage", "Переход к Google...");

        try {
            const redirectUrl =
                window.location.origin + window.location.pathname;

            const { error } =
                await supabaseClient.auth.signInWithOAuth({
                    provider: "google",
                    options: {
                        redirectTo: redirectUrl
                    }
                });

            if (error) throw error;

        } catch (error) {
            console.error("Google login error:", error);

            showMessage(
                "authMessage",
                "Ошибка входа: " + error.message
            );

            googleLoginButton.disabled = false;
        }
    });
}

/* ================= LOGOUT ================= */

const logoutButton = $("logoutButton");

if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
        logoutButton.disabled = true;

        try {
            const { error } =
                await supabaseClient.auth.signOut();

            if (error) throw error;

        } catch (error) {
            alert("Ошибка выхода: " + error.message);
            logoutButton.disabled = false;
        }
    });
}

/* ================= AUTH STATE ================= */

supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
        currentUser = null;
        cloudLoaded = false;
        applicationStarted = false;

        if (chatChannel) {
            supabaseClient.removeChannel(chatChannel);
            chatChannel = null;
        }

        clearInterval(refreshTimer);
        clearInterval(tickerTimer);

        showAuth();
        showMessage("authMessage", "Вы вышли из аккаунта.");

        return;
    }

    if (session && session.user) {
        currentUser = session.user;

        // Не запускаем тяжёлые запросы внутри auth callback.
        Promise.resolve().then(() => {
            openApplication(session.user);
        });
    }
});

/* ================= OPEN APPLICATION ================= */

async function openApplication(user) {
    if (openingApplication || applicationStarted) return;

    openingApplication = true;

    try {
        currentUser = user;
        showApplication();

        setText("userEmail", user.email || "Google user");
        setText("profileEmail", user.email || "Google user");

        await loadCloudData();

        const savedSymbol = cloudData.settings.symbol;
        const savedInterval = cloudData.settings.interval;

        const foundCoin = coins.find(
            coin => coin.symbol === savedSymbol
        );

        if (foundCoin) currentCoin = foundCoin;

        if (
            ["1m", "5m", "15m", "1h", "4h", "1d"].includes(savedInterval)
        ) {
            currentInterval = savedInterval;
        }

        showSMA = cloudData.settings.showSMA === true;
        showEMA = cloudData.settings.showEMA === true;
        showBB = cloudData.settings.showBB === true;
        showVolume = cloudData.settings.showVolume !== false;

        watchlist = Array.isArray(cloudData.settings.watchlist)
            ? cloudData.settings.watchlist
            : ["BTCUSDT", "ETHUSDT", "SOLUSDT"];

        applySavedTheme();
        updateControlStates();

        initializeChart();
        initializeNavigation();
        initializeDrawingTools();
        initializeIndicators();
        initializeTimeframes();
        initializeSearch();
        initializeChat();

        renderCoins();
        renderWatchlist();

        applicationStarted = true;

        await Promise.allSettled([
            loadMarket(),
            loadAllTickers(),
            loadChat()
        ]);

        startTickerUpdates();

        setText("connectionStatus", "Connected");
        setText("saveStatus", "Cloud sync ready");

    } catch (error) {
        console.error("Application startup error:", error);

        showAuth();
        showMessage(
            "authMessage",
            "Ошибка запуска: " + error.message
        );

    } finally {
        openingApplication = false;
    }
}

/* ================= CLOUD DATA ================= */

async function loadCloudData() {
    if (!currentUser) return;

    cloudLoaded = false;

    const { data, error } = await supabaseClient
        .from("user_data")
        .select("drawings, settings")
        .eq("user_id", currentUser.id)
        .maybeSingle();

    if (error) throw error;

    if (data) {
        cloudData.drawings =
            data.drawings && typeof data.drawings === "object"
                ? data.drawings
                : {};

        cloudData.settings =
            data.settings && typeof data.settings === "object"
                ? data.settings
                : {};
    } else {
        cloudData = {
            drawings: {},
            settings: {}
        };
    }

    cloudLoaded = true;
}

/* ================= SAVE CLOUD DATA ================= */

async function saveCloudData() {
    if (!currentUser || !cloudLoaded) return;

    const userId = currentUser.id;

    const payload = {
        user_id: userId,
        drawings: JSON.parse(JSON.stringify(cloudData.drawings)),
        settings: { ...cloudData.settings },
        updated_at: new Date().toISOString()
    };

    cloudSaveQueue = cloudSaveQueue
        .catch(() => {})
        .then(async () => {
            const { error } = await supabaseClient
                .from("user_data")
                .upsert(payload, {
                    onConflict: "user_id"
                });

            if (error) throw error;
        });

    try {
        await cloudSaveQueue;
        setText("saveStatus", "Cloud sync complete");
    } catch (error) {
        console.error("Cloud save error:", error);
        setText("saveStatus", "Cloud sync error");
    }
}

function saveSettings() {
    if (!cloudLoaded) return;

    cloudData.settings = {
        ...cloudData.settings,
        symbol: currentCoin.symbol,
        interval: currentInterval,
        showSMA,
        showEMA,
        showBB,
        showVolume,
        watchlist,
        theme: $("themeSelect")?.value || "dark"
    };

    saveCloudData();
}

/* ================= CHART INITIALIZATION ================= */

function initializeChart() {
    if (chart || !chartElement || !window.LightweightCharts) return;

    chart = LightweightCharts.createChart(chartElement, {
        width: chartElement.clientWidth || 800,
        height: 510,

        layout: {
            background: { color: "#101925" },
            textColor: "#9aaac0"
        },

        grid: {
            vertLines: { color: "#1b2939" },
            horzLines: { color: "#1b2939" }
        },

        crosshair: {
            mode: LightweightCharts.CrosshairMode.Normal
        },

        rightPriceScale: {
            borderColor: "#26364b"
        },

        timeScale: {
            borderColor: "#26364b",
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
        color: "#5ca9ff",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false
    });

    bbUpperSeries = chart.addLineSeries({
        color: "rgba(150,160,180,0.7)",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
    });

    bbMiddleSeries = chart.addLineSeries({
        color: "rgba(150,160,180,0.5)",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
    });

    bbLowerSeries = chart.addLineSeries({
        color: "rgba(150,160,180,0.7)",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
    });

    if (window.ResizeObserver) {
        new ResizeObserver(() => {
            if (chart && chartElement.clientWidth) {
                chart.applyOptions({
                    width: chartElement.clientWidth
                });
            }
        }).observe(chartElement);
    }

    chart.subscribeClick(handleChartClick);
}

/* ================= NAVIGATION ================= */

function initializeNavigation() {
    document.querySelectorAll(".nav-item[data-page]").forEach(button => {
        button.addEventListener("click", () => {
            const pageName = button.dataset.page;

            document.querySelectorAll(".nav-item").forEach(item => {
                item.classList.remove("active");
            });

            document.querySelectorAll(".page").forEach(page => {
                page.classList.remove("active");
            });

            button.classList.add("active");

            const page = $("page-" + pageName);
            if (page) page.classList.add("active");

            if (pageName === "charts" && chart) {
                setTimeout(() => {
                    chart.applyOptions({
                        width: chartElement.clientWidth
                    });
                    chart.timeScale().fitContent();
                }, 50);
            }

            if (pageName === "chat") loadChat();
        });
    });

    document.querySelectorAll("[data-goto]").forEach(button => {
        button.addEventListener("click", () => {
            const target = button.dataset.goto;
            document.querySelector(
                `.nav-item[data-page="${target}"]`
            )?.click();
        });
    });
}

/* ================= TIMEFRAMES ================= */

function initializeTimeframes() {
    document.querySelectorAll("[data-timeframe]").forEach(button => {
        button.addEventListener("click", async () => {
            const interval = button.dataset.timeframe;

            if (interval === currentInterval) return;

            currentInterval = interval;

            document.querySelectorAll("[data-timeframe]").forEach(item => {
                item.classList.toggle(
                    "active",
                    item.dataset.timeframe === interval
                );
            });

            saveSettings();
            await loadMarket();
        });
    });
}

/* ================= INDICATOR BUTTONS ================= */

function initializeIndicators() {
    const indicators = [
        ["smaButton", "sma", () => showSMA = !showSMA],
        ["emaButton", "ema", () => showEMA = !showEMA],
        ["bbButton", "bb", () => showBB = !showBB],
        ["volumeButton", "volume", () => showVolume = !showVolume]
    ];

    indicators.forEach(([id, name, toggle]) => {
        const button = $(id);
        if (!button) return;

        button.addEventListener("click", () => {
            toggle();

            button.classList.toggle(
                "active",
                name === "sma" ? showSMA :
                name === "ema" ? showEMA :
                name === "bb" ? showBB : showVolume
            );

            updateIndicators();
            saveSettings();
        });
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

/* ================= MARKET DATA ================= */

async function fetchBinance(path, params = {}) {
    const query = new URLSearchParams(params);

    const response = await fetch(
        `${BINANCE_API}/${path}?${query.toString()}`
    );

    if (!response.ok) {
        throw new Error("Binance API: HTTP " + response.status);
    }

    return response.json();
}

async function loadMarket() {
    if (!chart || !currentCoin) return;

    clearInterval(refreshTimer);

    setText("chartStatus", "Loading market data...");
    setText("chartError", "");

    setText("assetName", currentCoin.name);
    setText("assetSymbol", currentCoin.symbol);

    try {
        const data = await fetchBinance("klines", {
            symbol: currentCoin.symbol,
            interval: currentInterval,
            limit: "300"
        });

        candles = data.map(item => ({
            time: Math.floor(Number(item[0]) / 1000),
            open: Number(item[1]),
            high: Number(item[2]),
            low: Number(item[3]),
            close: Number(item[4]),
            volume: Number(item[5])
        }));

        if (!candles.length) {
            throw new Error("Нет доступных свечей.");
        }

        candleSeries.setData(candles.map(c => ({
            time: c.time,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close
        })));

        volumeSeries.setData(candles.map(c => ({
            time: c.time,
            value: c.volume,
            color: c.close >= c.open
                ? "rgba(32,201,151,0.35)"
                : "rgba(240,108,118,0.35)"
        })));

        volumeSeries.applyOptions({
            visible: showVolume
        });

        chart.timeScale().fitContent();

        updateIndicators();
        updateInformation();
        restoreDrawings();

        setText("chartStatus", "Connected · Binance");

        await Promise.allSettled([
            loadOrderBook(),
            loadRecentTrades()
        ]);

        refreshTimer = setInterval(refreshLatestCandle, 10000);

    } catch (error) {
        console.error("Market loading error:", error);

        setText("chartStatus", "Connection error");
        setText("chartError", error.message);
    }
}

/* ================= LIVE CANDLE ================= */

async function refreshLatestCandle() {
    if (!currentCoin || !candles.length) return;

    try {
        const data = await fetchBinance("klines", {
            symbol: currentCoin.symbol,
            interval: currentInterval,
            limit: "1"
        });

        if (!data.length) return;

        const item = data[0];

        const candle = {
            time: Math.floor(Number(item[0]) / 1000),
            open: Number(item[1]),
            high: Number(item[2]),
            low: Number(item[3]),
            close: Number(item[4]),
            volume: Number(item[5])
        };

        const last = candles[candles.length - 1];

        if (candle.time > last.time) {
            candles.push(candle);
            if (candles.length > 300) candles.shift();
        } else {
            candles[candles.length - 1] = candle;
        }

        candleSeries.update({
            time: candle.time,
            open: candle.open,
            high: candle.high,
            low: candle.low,
            close: candle.close
        });

        volumeSeries.update({
            time: candle.time,
            value: candle.volume,
            color: candle.close >= candle.open
                ? "rgba(32,201,151,0.35)"
                : "rgba(240,108,118,0.35)"
        });

        updateIndicators();
        updateInformation();

    } catch (error) {
        console.warn("Candle refresh:", error);
    }
}

/* ================= INDICATORS ================= */

function calculateSMA(period) {
    const result = [];

    for (let i = period - 1; i < candles.length; i++) {
        const slice = candles.slice(i - period + 1, i + 1);
        const average = slice.reduce((sum, c) => sum + c.close, 0) / period;

        result.push({
            time: candles[i].time,
            value: average
        });
    }

    return result;
}

function calculateEMA(period) {
    const result = [];
    if (candles.length < period) return result;

    const multiplier = 2 / (period + 1);

    let previous = candles
        .slice(0, period)
        .reduce((sum, c) => sum + c.close, 0) / period;

    result.push({
        time: candles[period - 1].time,
        value: previous
    });

    for (let i = period; i < candles.length; i++) {
        previous =
            (candles[i].close - previous) * multiplier + previous;

        result.push({
            time: candles[i].time,
            value: previous
        });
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
            .map(c => c.close);

        const mean = values.reduce((a, b) => a + b, 0) / period;

        const variance = values.reduce(
            (sum, value) => sum + Math.pow(value - mean, 2),
            0
        ) / period;

        const deviation = Math.sqrt(variance);

        upper.push({
            time: candles[i].time,
            value: mean + multiplier * deviation
        });

        middle.push({
            time: candles[i].time,
            value: mean
        });

        lower.push({
            time: candles[i].time,
            value: mean - multiplier * deviation
        });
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

        averageGain =
            (averageGain * (period - 1) + Math.max(change, 0)) / period;

        averageLoss =
            (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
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

    return ranges.slice(-period).reduce((a, b) => a + b, 0) / period;
}

function calculateMACD() {
    const fast = calculateEMA(12);
    const slow = calculateEMA(26);

    if (!fast.length || !slow.length) return null;

    return fast[fast.length - 1].value -
        slow[slow.length - 1].value;
}

function updateIndicators() {
    if (!candles.length || !chart) return;

    smaSeries.setData(showSMA ? calculateSMA(20) : []);
    emaSeries.setData(showEMA ? calculateEMA(20) : []);

    const bb = calculateBollinger();

    bbUpperSeries.setData(showBB ? bb.upper : []);
    bbMiddleSeries.setData(showBB ? bb.middle : []);
    bbLowerSeries.setData(showBB ? bb.lower : []);

    volumeSeries.applyOptions({
        visible: showVolume
    });

    const rsi = calculateRSI();
    const atr = calculateATR();
    const macd = calculateMACD();
    const ema = calculateEMA(20);

    setText("rsiValue", rsi === null ? "--" : rsi.toFixed(2));
    setText("atrValue", atr === null ? "--" : formatPrice(atr));
    setText("macdValue", macd === null ? "--" : macd.toFixed(4));
    setText(
        "emaValue",
        ema.length ? formatPrice(ema[ema.length - 1].value) : "--"
    );

    setText("analyticsRSI", rsi === null ? "--" : rsi.toFixed(2));
    setText("analyticsATR", atr === null ? "--" : formatPrice(atr));
    setText("analyticsMACD", macd === null ? "--" : macd.toFixed(4));
    setText(
        "analyticsEMA",
        ema.length ? formatPrice(ema[ema.length - 1].value) : "--"
    );
}

/* ================= CHART INFORMATION ================= */

function updateInformation() {
    if (!candles.length) return;

    const last = candles[candles.length - 1];

    setText("currentPrice", "$" + formatPrice(last.close));
    setText("openPrice", "$" + formatPrice(last.open));
    setText("highPrice", "$" + formatPrice(last.high));
    setText("lowPrice", "$" + formatPrice(last.low));
    setText("volume", formatVolume(last.volume));

    const change = last.open
        ? ((last.close - last.open) / last.open) * 100
        : 0;

    const priceChange = $("priceChange");

    if (priceChange) {
        priceChange.textContent =
            (change >= 0 ? "+" : "") + change.toFixed(2) + "%";

        priceChange.className =
            "price-change " + (change < 0 ? "negative" : "");
    }
}

/* ================= MARKET TICKERS ================= */

async function loadAllTickers() {
    try {
        const data = await fetchBinance("ticker/24hr");

        tickerData = data.filter(item =>
            item.symbol.endsWith("USDT")
        );

        renderDashboard();
        renderScanner();
        renderWatchlist();

    } catch (error) {
        console.error("Ticker loading error:", error);
        setText("connectionStatus", "Market data unavailable");
    }
}

function startTickerUpdates() {
    clearInterval(tickerTimer);

    tickerTimer = setInterval(loadAllTickers, 60000);
}

function getTicker(symbol) {
    return tickerData.find(item => item.symbol === symbol);
}

/* ================= DASHBOARD ================= */

function renderDashboard() {
    const mainSymbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"];

    mainSymbols.forEach(symbol => {
        const ticker = getTicker(symbol);
        if (!ticker) return;

        const short = symbol.replace("USDT", "");

        setText("dash" + short, "$" + formatPrice(ticker.lastPrice));

        const change = Number(ticker.priceChangePercent);
        const el = $("dash" + short + "Change");

        if (el) {
            el.textContent =
                (change >= 0 ? "+" : "") + change.toFixed(2) + "%";

            el.className = change < 0 ? "negative" : "positive";
        }
    });

    const body = $("dashboardMarkets");
    if (!body) return;

    const selected = coins.slice(0, 8);

    body.innerHTML = selected.map(coin => {
        const ticker = getTicker(coin.symbol);
        if (!ticker) return "";

        const change = Number(ticker.priceChangePercent);

        return `
            <tr>
                <td>${escapeHTML(coin.name)} (${escapeHTML(coin.short)})</td>
                <td>$${formatPrice(ticker.lastPrice)}</td>
                <td class="${change < 0 ? "negative" : "positive"}">
                    ${change.toFixed(2)}%
                </td>
                <td>${formatVolume(ticker.quoteVolume)}</td>
            </tr>
        `;
    }).join("");
}

/* ================= SCANNER ================= */

function renderScanner() {
    const body = $("scannerTable");
    if (!body) return;

    const selected = tickerData
        .filter(item => coins.some(c => c.symbol === item.symbol))
        .sort((a, b) =>
            Math.abs(Number(b.priceChangePercent)) -
            Math.abs(Number(a.priceChangePercent))
        );

    body.innerHTML = selected.map(item => {
        const change = Number(item.priceChangePercent);
        const coin = coins.find(c => c.symbol === item.symbol);

        return `
            <tr>
                <td>${escapeHTML(coin?.name || item.symbol)}</td>
                <td>$${formatPrice(item.lastPrice)}</td>
                <td class="${change < 0 ? "negative" : "positive"}">
                    ${change.toFixed(2)}%
                </td>
                <td>$${formatPrice(item.highPrice)}</td>
                <td>$${formatPrice(item.lowPrice)}</td>
                <td>${formatVolume(item.quoteVolume)}</td>
            </tr>
        `;
    }).join("");
}

$("refreshScanner")?.addEventListener("click", loadAllTickers);

/* ================= COIN LIST ================= */

function renderCoins(filter = "") {
    const list = $("coinList");
    if (!list) return;

    const filtered = coins.filter(coin =>
        (coin.name + coin.symbol + coin.short)
            .toLowerCase()
            .includes(filter.toLowerCase())
    );

    list.innerHTML = "";

    filtered.forEach(coin => {
        const button = document.createElement("button");
        button.className = "coin-item";

        if (coin.symbol === currentCoin.symbol) {
            button.classList.add("selected");
        }

        const left = document.createElement("span");
        left.className = "coin-left";

        const name = document.createElement("span");
        name.className = "coin-name";
        name.textContent = coin.name;

        const symbol = document.createElement("span");
        symbol.className = "coin-symbol";
        symbol.textContent = coin.short;

        const arrow = document.createElement("span");
        arrow.className = "coin-price";
        arrow.textContent = "›";

        left.append(name, symbol);
        button.append(left, arrow);

        button.addEventListener("click", async () => {
            currentCoin = coin;

            renderCoins($("marketSearch")?.value || "");
            saveSettings();

            await loadMarket();
        });

        list.appendChild(button);
    });
}

function initializeSearch() {
    $("marketSearch")?.addEventListener("input", event => {
        renderCoins(event.target.value);
    });
}

/* ================= ORDER BOOK ================= */

async function loadOrderBook() {
    const box = $("orderBook");
    if (!box) return;

    try {
        const data = await fetchBinance("depth", {
            symbol: currentCoin.symbol,
            limit: "10"
        });

        const asks = data.asks.slice(0, 8).reverse();
        const bids = data.bids.slice(0, 8);

        box.innerHTML = `
            <div class="order-heading">
                <span>Price</span><span>Amount</span>
            </div>
            ${asks.map(row => `
                <div class="order-row negative">
                    <span>${formatPrice(row[0])}</span>
                    <span>${formatVolume(row[1])}</span>
                </div>
            `).join("")}
            <div class="order-separator">Spread</div>
            ${bids.map(row => `
                <div class="order-row positive">
                    <span>${formatPrice(row[0])}</span>
                    <span>${formatVolume(row[1])}</span>
                </div>
            `).join("")}
        `;

    } catch (error) {
        box.textContent = "Order book unavailable: " + error.message;
    }
}

/* ================= RECENT TRADES ================= */

async function loadRecentTrades() {
    const box = $("recentTrades");
    if (!box) return;

    try {
        const data = await fetchBinance("trades", {
            symbol: currentCoin.symbol,
            limit: "15"
        });

        box.innerHTML = data.slice().reverse().map(trade => `
            <div class="trade-row">
                <span class="${trade.isBuyerMaker ? "negative" : "positive"}">
                    ${formatPrice(trade.price)}
                </span>
                <span>${formatVolume(trade.qty)}</span>
                <span>${new Date(trade.time).toLocaleTimeString()}</span>
            </div>
        `).join("");

    } catch (error) {
        box.textContent = "Recent trades unavailable.";
    }
}

/* ================= WATCHLIST ================= */

function renderWatchlist() {
    const body = $("watchlistTable");
    if (!body) return;

    const valid = watchlist.filter(symbol =>
        coins.some(coin => coin.symbol === symbol)
    );

    if (!valid.length) {
        body.innerHTML =
            '<tr><td colspan="4">Your watchlist is empty.</td></tr>';
        return;
    }

    body.innerHTML = valid.map(symbol => {
        const coin = coins.find(c => c.symbol === symbol);
        const ticker = getTicker(symbol);

        const price = ticker
            ? "$" + formatPrice(ticker.lastPrice)
            : "--";

        const change = ticker
            ? Number(ticker.priceChangePercent)
            : null;

        return `
            <tr>
                <td>${escapeHTML(coin.name)} (${coin.short})</td>
                <td>${price}</td>
                <td class="${change !== null && change < 0 ? "negative" : "positive"}">
                    ${change === null ? "--" : change.toFixed(2) + "%"}
                </td>
                <td>
                    <button class="remove-watchlist"
                        data-remove="${escapeHTML(symbol)}">
                        Remove
                    </button>
                    <button class="open-watchlist"
                        data-open="${escapeHTML(symbol)}">
                        Open
                    </button>
                </td>
            </tr>
        `;
    }).join("");

    body.querySelectorAll("[data-remove]").forEach(button => {
        button.addEventListener("click", () => {
            watchlist = watchlist.filter(
                symbol => symbol !== button.dataset.remove
            );

            saveSettings();
            renderWatchlist();
        });
    });

    body.querySelectorAll("[data-open]").forEach(button => {
        button.addEventListener("click", () => {
            const coin = coins.find(
                c => c.symbol === button.dataset.open
            );

            if (!coin) return;

            currentCoin = coin;
            renderCoins();

            document.querySelector(
                '.nav-item[data-page="charts"]'
            )?.click();

            loadMarket();
        });
    });
}

/* ================= ADD TO WATCHLIST ================= */

function addToWatchlist(symbol) {
    if (!watchlist.includes(symbol)) {
        watchlist.push(symbol);
        saveSettings();
        renderWatchlist();
    }
}

/* ================= CHAT ================= */

let chatLoaded = false;

function initializeChat() {
    const form = $("chatForm");
    if (!form || form.dataset.initialized === "true") return;

    form.dataset.initialized = "true";

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const input = $("chatInput");
        const button = $("chatSendButton");

        if (!input || !currentUser) return;

        const message = input.value.trim();

        if (!message || message.length > 1000) return;

        button.disabled = true;
        setNotice("chatNotice", "Sending...");

        try {
            const username =
                currentUser.user_metadata?.full_name ||
                currentUser.user_metadata?.name ||
                currentUser.email?.split("@")[0] ||
                "User";

            const { error } = await supabaseClient
                .from("chat_messages")
                .insert({
                    user_id: currentUser.id,
                    username: username.slice(0, 40),
                    message
                });

            if (error) throw error;

            input.value = "";
            setNotice("chatNotice", "");

            await loadChat();

        } catch (error) {
            console.error("Chat send error:", error);
            setNotice("chatNotice", "Send error: " + error.message, true);

        } finally {
            button.disabled = false;
        }
    });

    if (!chatChannel) {
        chatChannel = supabaseClient
            .channel("riteil-community-chat")
            .on(
                "postgres_changes",
                {
                    event: "INSERT",
                    schema: "public",
                    table: "chat_messages"
                },
                () => loadChat()
            )
            .subscribe(status => {
                setText(
                    "chatConnectionStatus",
                    status === "SUBSCRIBED"
                        ? "Live"
                        : "Connecting..."
                );
            });
    }
}

async function loadChat() {
    const box = $("chatMessages");
    if (!box || !currentUser) return;

    try {
        const { data, error } = await supabaseClient
            .from("chat_messages")
            .select("id, user_id, username, message, created_at")
            .order("created_at", { ascending: true })
            .limit(100);

        if (error) throw error;

        if (!data || !data.length) {
            box.innerHTML = `
                <div class="chat-placeholder">
                    <h3>Welcome to RITEIL Community</h3>
                    <p>No messages yet. Start the discussion.</p>
                </div>
            `;
            chatLoaded = true;
            return;
        }

        box.innerHTML = data.map(item => {
            const date = new Date(item.created_at);
            const own = item.user_id === currentUser.id;

            return `
                <div class="chat-message ${own ? "own-message" : ""}">
                    <div class="chat-message-header">
                        <strong>${escapeHTML(item.username)}</strong>
                        <small>${date.toLocaleString()}</small>
                    </div>
                    <p>${escapeHTML(item.message)}</p>
                </div>
            `;
        }).join("");

        box.scrollTop = box.scrollHeight;
        chatLoaded = true;

    } catch (error) {
        console.error("Chat loading error:", error);
        setNotice("chatNotice", "Chat error: " + error.message, true);
    }
}

/* ================= DRAWING SYSTEM ================= */

function storageKey() {
    return currentCoin.symbol + "_" + currentInterval;
}

function clearDrawingSeries() {
    if (!chart) return;

    drawingSeries.forEach(series => {
        try {
            chart.removeSeries(series);
        } catch (error) {
            console.warn(error);
        }
    });

    drawingSeries = [];
}

function addLine(points, color = "#f5c451") {
    if (!chart) return;

    const series = chart.addLineSeries({
        color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false
    });

    series.setData(points);
    drawingSeries.push(series);
}

function drawSavedItem(item) {
    if (!item || !chart) return;

    if (item.type === "horizontal") {
        addLine([
            { time: item.time1, value: item.price },
            { time: item.time2, value: item.price }
        ], item.color);
    }

    if (item.type === "vertical") {
        addLine([
            { time: item.time, value: item.price1 },
            { time: item.time, value: item.price2 }
        ], item.color);
    }

    if (item.type === "trend") {
        addLine([
            { time: item.time1, value: item.price1 },
            { time: item.time2, value: item.price2 }
        ], item.color);
    }

    if (item.type === "rectangle") {
        const left = Math.min(item.time1, item.time2);
        const right = Math.max(item.time1, item.time2);
        const top = Math.max(item.price1, item.price2);
        const bottom = Math.min(item.price1, item.price2);

        addLine([
            { time: left, value: top },
            { time: right, value: top }
        ], item.color);

        addLine([
            { time: left, value: bottom },
            { time: right, value: bottom }
        ], item.color);

        addLine([
            { time: left, value: top },
            { time: left, value: bottom }
        ], item.color);

        addLine([
            { time: right, value: top },
            { time: right, value: bottom }
        ], item.color);
    }
}

function restoreDrawings() {
    if (!chart) return;

    clearDrawingSeries();

    drawings = Array.isArray(cloudData.drawings[storageKey()])
        ? cloudData.drawings[storageKey()]
        : [];

    drawings.forEach(drawSavedItem);
}

function saveDrawings() {
    if (!cloudLoaded) return;

    cloudData.drawings[storageKey()] =
        JSON.parse(JSON.stringify(drawings));

    saveCloudData();
}

function finishDrawing(item) {
    drawings.push(item);
    drawSavedItem(item);
    saveDrawings();
}

function setTool(tool) {
    activeTool = tool;
    drawingStart = null;

    document.querySelectorAll("[data-drawing]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.drawing === tool
        );
    });

    const hints = {
        cursor: "Cursor: navigate and zoom the chart.",
        trend: "Trend line: select two points.",
        horizontal: "Horizontal line: select a price.",
        vertical: "Vertical line: select a time.",
        rectangle: "Rectangle: select two opposite points."
    };

    setText("drawingHint", hints[tool] || "");
}

function initializeDrawingTools() {
    document.querySelectorAll("[data-drawing]").forEach(button => {
        button.addEventListener("click", () => {
            setTool(button.dataset.drawing);
        });
    });

    $("undoButton")?.addEventListener("click", () => {
        if (!drawings.length) return;

        drawings.pop();
        restoreDrawings();
        saveDrawings();
    });

    $("clearButton")?.addEventListener("click", () => {
        if (!drawings.length) return;

        if (!confirm("Удалить все рисунки этого графика?")) return;

        drawings = [];
        clearDrawingSeries();
        saveDrawings();
    });

    setTool("cursor");
}

function getChartPoint(param) {
    if (!param || !param.point || param.time === undefined) return null;

    const price = candleSeries.coordinateToPrice(param.point.y);

    if (price === null || price === undefined) return null;

    let time = param.time;

    if (typeof time !== "number") {
        if (time.year && time.month && time.day) {
            time = Math.floor(Date.UTC(
                time.year,
                time.month - 1,
                time.day
            ) / 1000);
        } else {
            return null;
        }
    }

    return { time, price };
}

function handleChartClick(param) {
    if (activeTool === "cursor" || !cloudLoaded) return;

    const point = getChartPoint(param);
    if (!point || !candles.length) return;

    if (activeTool === "horizontal") {
        finishDrawing({
            type: "horizontal",
            time1: candles[0].time,
            time2: candles[candles.length - 1].time,
            price: point.price,
            color: "#f5c451"
        });

        return;
    }

    if (activeTool === "vertical") {
        const minPrice = Math.min(...candles.map(c => c.low));
        const maxPrice = Math.max(...candles.map(c => c.high));

        finishDrawing({
            type: "vertical",
            time: point.time,
            price1: minPrice,
            price2: maxPrice,
            color: "#5ca9ff"
        });

        return;
    }

    if (!drawingStart) {
        drawingStart = point;
        setText("drawingHint", "Первая точка выбрана. Выбери вторую.");
        return;
    }

    const start = drawingStart;
    drawingStart = null;

    if (activeTool === "trend") {
        finishDrawing({
            type: "trend",
            time1: start.time,
            price1: start.price,
            time2: point.time,
            price2: point.price,
            color: "#f5c451"
        });
    }

    if (activeTool === "rectangle") {
        finishDrawing({
            type: "rectangle",
            time1: start.time,
            price1: start.price,
            time2: point.time,
            price2: point.price,
            color: "#5ca9ff"
        });
    }

    setText("drawingHint", "Рисунок сохранён.");
}

/* ================= THEMES ================= */

function applySavedTheme() {
    const theme = cloudData.settings.theme || "dark";

    const select = $("themeSelect");

    if (select) {
        select.value = theme;
        document.documentElement.dataset.theme = theme;
    }
}

$("themeSelect")?.addEventListener("change", event => {
    document.documentElement.dataset.theme = event.target.value;
    saveSettings();
});

/* ================= INITIAL SESSION CHECK ================= */

async function checkExistingSession() {
    try {
        const { data, error } =
            await supabaseClient.auth.getSession();

        if (error) throw error;

        if (data.session?.user) {
            await openApplication(data.session.user);
        } else {
            showAuth();
        }

    } catch (error) {
        console.error("Session check error:", error);

        showAuth();

        showMessage(
            "authMessage",
            "Не удалось проверить вход: " + error.message
        );
    }
}

/* ================= START ================= */

showAuth();

checkExistingSession();

console.log("RITEIL TRADING V8.0 initialized.");
