
/* =========================================================
   RITEIL TRADING V9.1
   MARKET INTELLIGENCE TERMINAL
   SUPABASE + BINANCE + LIGHTWEIGHT CHARTS
   EDUCATIONAL / READ-ONLY MARKET ANALYTICS
   ========================================================= */

"use strict";

/* ================= CONFIGURATION ================= */

const VERSION = "9.1";

const SUPABASE_URL = "https://avnbuowbqnezslwercvo.supabase.co";
const SUPABASE_KEY = "sb_publishable_bCy1Ze8u_PjeaYabAUvRPQ_zvT1v-YP";

const BINANCE_API = "https://data-api.binance.vision/api/v3";

const supabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

/* ================= APPLICATION STATE ================= */

const state = {
    user: null,
    session: null,

    currentPage: "dashboard",

    currentSymbol: "BTCUSDT",
    currentInterval: "15m",

    chart: null,
    candleSeries: null,
    volumeSeries: null,

    smaSeries: null,
    emaSeries: null,
    bbUpperSeries: null,
    bbMiddleSeries: null,
    bbLowerSeries: null,

    candles: [],
    marketData: [],
    watchlist: ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"],

    indicators: {
        sma: false,
        ema: false,
        bb: false,
        volume: true
    },

    drawings: [],
    selectedDrawing: "cursor",

    realtimeChannel: null,
    chatMessages: [],

    cloudSettings: {},
    chartInitialized: false,

    scannerLoading: false,
    marketLoading: false,

    intervals: [],
    chartResizeObserver: null
};

const $ = (id) => document.getElementById(id);

/* ================= UTILITIES ================= */

function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value;
}

function setHTML(id, value) {
    const element = $(id);
    if (element) element.innerHTML = value;
}

function showElement(id, visible = true) {
    const element = $(id);
    if (element) element.style.display = visible ? "" : "none";
}

function formatPrice(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) return "--";

    return new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: number < 1 ? 6 : 2
    }).format(number);
}

function formatCompact(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) return "--";

    return new Intl.NumberFormat("en-US", {
        notation: "compact",
        maximumFractionDigits: 2
    }).format(number);
}

function formatPercent(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) return "--";

    return `${number >= 0 ? "+" : ""}${number.toFixed(2)}%`;
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function setStatus(message, type = "normal") {
    const element = $("connectionStatus");
    if (!element) return;

    element.textContent = message;
    element.dataset.status = type;

    const dot = $("connectionDot");
    if (dot) {
        dot.classList.toggle("offline", type === "error");
    }
}

function setChatNotice(message, type = "normal") {
    const element = $("chatNotice");
    if (!element) return;

    element.textContent = message;
    element.dataset.status = type;
}

function setSaveStatus(message) {
    setText("saveStatus", message);
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/* ================= INITIALIZATION ================= */

document.addEventListener("DOMContentLoaded", async () => {
    try {
        initializeNavigation();
        initializeAuthentication();
        initializeChartControls();
        initializeChat();
        initializeProfileSettings();
        initializeScanner();

        const { data, error } = await supabase.auth.getSession();

        if (error) throw error;

        if (data.session) {
            await openApplication(data.session);
        } else {
            showAuthentication();
        }

        supabase.auth.onAuthStateChange((event, session) => {
            if (event === "SIGNED_IN" && session) {
                setTimeout(() => openApplication(session), 0);
            }

            if (event === "SIGNED_OUT") {
                closeApplication();
            }
        });

    } catch (error) {
        console.error("Application startup error:", error);
        showAuthentication();
        setText("authMessage", "Application startup error. Please refresh.");
    }
});

/* ================= AUTHENTICATION ================= */

function initializeAuthentication() {
    $("googleLoginButton")?.addEventListener("click", loginWithGoogle);

    $("logoutButton")?.addEventListener("click", logout);
}

function showAuthentication() {
    showElement("authScreen", true);
    showElement("appShell", false);
}

async function loginWithGoogle() {
    const button = $("googleLoginButton");

    if (button) {
        button.disabled = true;
        button.textContent = "Connecting...";
    }

    setText("authMessage", "");

    try {
        const { error } = await supabase.auth.signInWithOAuth({
            provider: "google",
            options: {
                redirectTo: window.location.origin +
                    window.location.pathname
            }
        });

        if (error) throw error;

    } catch (error) {
        console.error("Google login error:", error);
        setText("authMessage", error.message || "Google login failed.");

        if (button) {
            button.disabled = false;
            button.innerHTML = "<span>G</span> Continue with Google";
        }
    }
}

async function logout() {
    try {
        if (state.realtimeChannel) {
            await supabase.removeChannel(state.realtimeChannel);
            state.realtimeChannel = null;
        }

        stopApplicationIntervals();

        const { error } = await supabase.auth.signOut();

        if (error) throw error;

    } catch (error) {
        console.error("Logout error:", error);
        alert("Logout error: " + error.message);
    }
}

async function openApplication(session) {
    if (!session?.user) return;

    state.session = session;
    state.user = session.user;

    showElement("authScreen", false);
    showElement("appShell", true);

    setText("userEmail", state.user.email || "User");
    setText("profileEmail", state.user.email || "User");

    setStatus("Connected", "success");

    initializeChart();

    await loadCloudSettings();

    await loadMarketData();
    await loadScanner();

    await loadChatMessages();
    subscribeToChat();

    await updateDashboard();

    startApplicationIntervals();

    navigateTo("dashboard");
}

async function closeApplication() {
    state.user = null;
    state.session = null;

    if (state.realtimeChannel) {
        await supabase.removeChannel(state.realtimeChannel);
        state.realtimeChannel = null;
    }

    stopApplicationIntervals();

    showAuthentication();
}

/* ================= NAVIGATION ================= */

function initializeNavigation() {
    document.querySelectorAll("[data-page]").forEach(button => {
        button.addEventListener("click", () => {
            navigateTo(button.dataset.page);
        });
    });

    document.querySelectorAll("[data-goto]").forEach(button => {
        button.addEventListener("click", () => {
            navigateTo(button.dataset.goto);
        });
    });
}

function navigateTo(page) {
    if (!$( "page-" + page)) return;

    state.currentPage = page;

    document.querySelectorAll(".page").forEach(element => {
        element.classList.toggle(
            "active",
            element.id === "page-" + page
        );
    });

    document.querySelectorAll(".nav-item").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.page === page
        );
    });

    if (page === "charts") {
        setTimeout(() => {
            initializeChart();
            resizeChart();
            loadChartData();
        }, 100);
    }

    if (page === "scanner") {
        loadScanner();
    }

    if (page === "watchlist") {
        renderWatchlist();
    }

    if (page === "chat") {
        loadChatMessages();
    }
}

/* ================= BINANCE API ================= */

async function apiRequest(endpoint) {
    const response = await fetch(BINANCE_API + endpoint);

    if (!response.ok) {
        throw new Error(`Market API error: ${response.status}`);
    }

    return response.json();
}

async function getTicker(symbol) {
    return apiRequest(`/ticker/24hr?symbol=${encodeURIComponent(symbol)}`);
}

async function loadMarketData() {
    if (state.marketLoading) return;

    state.marketLoading = true;

    try {
        const data = await apiRequest("/ticker/24hr");

        state.marketData = data.filter(item =>
            item.symbol.endsWith("USDT")
        );

        renderDashboardMarkets();
        renderCoinList();
        renderWatchlist();

    } catch (error) {
        console.error("Market loading error:", error);
        setStatus("Market data unavailable", "error");
    } finally {
        state.marketLoading = false;
    }
}

/* ================= DASHBOARD ================= */

async function updateDashboard() {
    const symbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"];

    for (const symbol of symbols) {
        try {
            const ticker = await getTicker(symbol);

            const short = symbol.replace("USDT", "");

            setText("dash" + short, "$" + formatPrice(ticker.lastPrice));

            const change = Number(ticker.priceChangePercent);

            const changeElement = $("dash" + short + "Change");

            if (changeElement) {
                changeElement.textContent = formatPercent(change);
                changeElement.classList.toggle("positive", change >= 0);
                changeElement.classList.toggle("negative", change < 0);
            }

        } catch (error) {
            console.error(symbol, error);
        }
    }

    renderDashboardMarkets();
}

function renderDashboardMarkets() {
    const container = $("dashboardMarkets");
    if (!container) return;

    const selected = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "ADAUSDT"];

    const items = state.marketData.filter(item =>
        selected.includes(item.symbol)
    );

    if (!items.length) {
        container.innerHTML = `<tr><td colspan="4">No market data.</td></tr>`;
        return;
    }

    container.innerHTML = items.map(item => {
        const change = Number(item.priceChangePercent);

        return `
            <tr data-symbol="${escapeHTML(item.symbol)}">
                <td><strong>${escapeHTML(item.symbol)}</strong></td>
                <td>$${formatPrice(item.lastPrice)}</td>
                <td class="${change >= 0 ? "positive" : "negative"}">
                    ${formatPercent(change)}
                </td>
                <td>${formatCompact(item.quoteVolume)}</td>
            </tr>
        `;
    }).join("");

    container.querySelectorAll("tr[data-symbol]").forEach(row => {
        row.addEventListener("click", () => {
            selectSymbol(row.dataset.symbol);
            navigateTo("charts");
        });
    });
}

/* ================= CHART INITIALIZATION ================= */

function initializeChart() {
    const container = $("chart");

    if (!container || state.chartInitialized) return;

    if (!window.LightweightCharts) {
        setText("chartError", "Chart library failed to load.");
        return;
    }

    try {
        state.chart = LightweightCharts.createChart(container, {
            width: container.clientWidth || 800,
            height: 440,

            layout: {
                background: { color: "#0e1725" },
                textColor: "#9aabc0"
            },

            grid: {
                vertLines: { color: "#19283b" },
                horzLines: { color: "#19283b" }
            },

            crosshair: {
                mode: LightweightCharts.CrosshairMode.Normal
            },

            rightPriceScale: {
                borderColor: "#243449"
            },

            timeScale: {
                borderColor: "#243449",
                timeVisible: true,
                secondsVisible: false
            },

            localization: {
                priceFormatter: price => "$" + formatPrice(price)
            }
        });

        state.candleSeries = state.chart.addCandlestickSeries({
            upColor: "#16c784",
            downColor: "#ea3943",
            borderUpColor: "#16c784",
            borderDownColor: "#ea3943",
            wickUpColor: "#16c784",
            wickDownColor: "#ea3943"
        });

        state.volumeSeries = state.chart.addHistogramSeries({
            priceFormat: { type: "volume" },
            priceScaleId: "",
            scaleMargins: {
                top: 0.82,
                bottom: 0
            }
        });

        state.smaSeries = state.chart.addLineSeries({
            color: "#f5c451",
            lineWidth: 2,
            visible: false,
            priceLineVisible: false
        });

        state.emaSeries = state.chart.addLineSeries({
            color: "#42a5f5",
            lineWidth: 2,
            visible: false,
            priceLineVisible: false
        });

        state.bbUpperSeries = state.chart.addLineSeries({
            color: "#ab8cff",
            lineWidth: 1,
            visible: false,
            priceLineVisible: false
        });

        state.bbMiddleSeries = state.chart.addLineSeries({
            color: "#ab8cff",
            lineWidth: 1,
            visible: false,
            priceLineVisible: false
        });

        state.bbLowerSeries = state.chart.addLineSeries({
            color: "#ab8cff",
            lineWidth: 1,
            visible: false,
            priceLineVisible: false
        });

        state.chartInitialized = true;

        if (window.ResizeObserver) {
            state.chartResizeObserver = new ResizeObserver(resizeChart);
            state.chartResizeObserver.observe(container);
        }

        loadChartData();

    } catch (error) {
        console.error("Chart initialization error:", error);
        setText("chartError", error.message);
    }
}

function resizeChart() {
    if (!state.chart || !$("chart")) return;

    const container = $("chart");

    state.chart.applyOptions({
        width: container.clientWidth,
        height: 440
    });
}

/* ================= CHART DATA ================= */

async function loadChartData() {
    if (!state.chartInitialized || !state.candleSeries) return;

    setText("chartStatus", "Loading chart...");
    setText("chartError", "");

    try {
        const symbol = state.currentSymbol;
        const interval = state.currentInterval;

        const data = await apiRequest(
            `/klines?symbol=${encodeURIComponent(symbol)}` +
            `&interval=${encodeURIComponent(interval)}&limit=300`
        );

        state.candles = data.map(item => ({
            time: Math.floor(item[0] / 1000),
            open: Number(item[1]),
            high: Number(item[2]),
            low: Number(item[3]),
            close: Number(item[4]),
            volume: Number(item[5])
        }));

        state.candleSeries.setData(state.candles);

        state.volumeSeries.setData(
            state.candles.map(item => ({
                time: item.time,
                value: item.volume,
                color: item.close >= item.open
                    ? "rgba(22,199,132,0.35)"
                    : "rgba(234,57,67,0.35)"
            }))
        );

        state.chart.timeScale().fitContent();

        updateIndicators();
        updateChartInformation();
        updateTechnicalStats();

        setText("chartStatus", "Market data loaded");

    } catch (error) {
        console.error("Chart data error:", error);
        setText("chartStatus", "Chart data unavailable");
        setText("chartError", error.message);
    }
}

function updateChartInformation() {
    const last = state.candles[state.candles.length - 1];

    if (!last) return;

    setText("currentPrice", "$" + formatPrice(last.close));
    setText("openPrice", "$" + formatPrice(last.open));
    setText("highPrice", "$" + formatPrice(last.high));
    setText("lowPrice", "$" + formatPrice(last.low));
    setText("volume", formatCompact(last.volume));

    setText("assetSymbol", state.currentSymbol);

    const names = {
        BTCUSDT: "Bitcoin",
        ETHUSDT: "Ethereum",
        BNBUSDT: "BNB",
        SOLUSDT: "Solana",
        XRPUSDT: "XRP",
        ADAUSDT: "Cardano",
        DOGEUSDT: "Dogecoin"
    };

    setText("assetName", names[state.currentSymbol] || state.currentSymbol);

    getTicker(state.currentSymbol).then(ticker => {
        const change = Number(ticker.priceChangePercent);

        setText("priceChange", formatPercent(change));

        const element = $("priceChange");

        if (element) {
            element.classList.toggle("positive", change >= 0);
            element.classList.toggle("negative", change < 0);
        }
    }).catch(console.error);
}

/* ================= SYMBOL SELECTION ================= */

async function selectSymbol(symbol) {
    if (!symbol || !symbol.endsWith("USDT")) return;

    state.currentSymbol = symbol;

    setText("assetSymbol", symbol);

    renderCoinList();
    loadChartData();
}

/* ================= TIMEFRAMES ================= */

function initializeChartControls() {
    document.querySelectorAll("[data-timeframe]").forEach(button => {
        button.addEventListener("click", () => {
            state.currentInterval = button.dataset.timeframe;

            document.querySelectorAll("[data-timeframe]").forEach(item => {
                item.classList.toggle("active", item === button);
            });

            loadChartData();
        });
    });

    document.querySelectorAll("[data-drawing]").forEach(button => {
        button.addEventListener("click", () => {
            state.selectedDrawing = button.dataset.drawing;

            document.querySelectorAll("[data-drawing]").forEach(item => {
                item.classList.toggle("active", item === button);
            });

            setText(
                "drawingHint",
                "Selected tool: " + state.selectedDrawing
            );
        });
    });

    $("smaButton")?.addEventListener("click", () => {
        state.indicators.sma = !state.indicators.sma;
        toggleIndicatorButton("smaButton", state.indicators.sma);
        updateIndicators();
    });

    $("emaButton")?.addEventListener("click", () => {
        state.indicators.ema = !state.indicators.ema;
        toggleIndicatorButton("emaButton", state.indicators.ema);
        updateIndicators();
    });

    $("bbButton")?.addEventListener("click", () => {
        state.indicators.bb = !state.indicators.bb;
        toggleIndicatorButton("bbButton", state.indicators.bb);
        updateIndicators();
    });

    $("volumeButton")?.addEventListener("click", () => {
        state.indicators.volume = !state.indicators.volume;
        toggleIndicatorButton("volumeButton", state.indicators.volume);

        state.volumeSeries?.applyOptions({
            visible: state.indicators.volume
        });
    });

    $("marketSearch")?.addEventListener("input", renderCoinList);

    $("undoButton")?.addEventListener("click", undoDrawing);
    $("clearButton")?.addEventListener("click", clearDrawings);
}

function toggleIndicatorButton(id, active) {
    $(id)?.classList.toggle("active", active);
}

/* ================= INDICATOR CALCULATIONS ================= */

function calculateSMA(values, period = 20) {
    const result = [];

    for (let i = period - 1; i < values.length; i++) {
        const slice = values.slice(i - period + 1, i + 1);

        const average = slice.reduce((sum, value) => sum + value, 0) / period;

        result.push(average);
    }

    return result;
}

function calculateEMA(values, period = 20) {
    if (values.length < period) return [];

    const multiplier = 2 / (period + 1);

    let previous = values
        .slice(0, period)
        .reduce((sum, value) => sum + value, 0) / period;

    const result = [previous];

    for (let i = period; i < values.length; i++) {
        previous = (values[i] - previous) * multiplier + previous;
        result.push(previous);
    }

    return result;
}

function calculateRSI(values, period = 14) {
    if (values.length <= period) return null;

    let gains = 0;
    let losses = 0;

    for (let i = 1; i <= period; i++) {
        const difference = values[i] - values[i - 1];

        if (difference >= 0) gains += difference;
        else losses += Math.abs(difference);
    }

    let averageGain = gains / period;
    let averageLoss = losses / period;

    for (let i = period + 1; i < values.length; i++) {
        const difference = values[i] - values[i - 1];

        const gain = Math.max(difference, 0);
        const loss = Math.max(-difference, 0);

        averageGain = ((averageGain * (period - 1)) + gain) / period;
        averageLoss = ((averageLoss * (period - 1)) + loss) / period;
    }

    if (averageLoss === 0) return 100;

    const rs = averageGain / averageLoss;

    return 100 - (100 / (1 + rs));
}

function calculateATR(candles, period = 14) {
    if (candles.length <= period) return null;

    const trueRanges = [];

    for (let i = 1; i < candles.length; i++) {
        const current = candles[i];
        const previous = candles[i - 1];

        const range = Math.max(
            current.high - current.low,
            Math.abs(current.high - previous.close),
            Math.abs(current.low - previous.close)
        );

        trueRanges.push(range);
    }

    return trueRanges.slice(-period).reduce(
        (sum, value) => sum + value, 0
    ) / period;
}

function calculateMACD(values) {
    const fast = calculateEMA(values, 12);
    const slow = calculateEMA(values, 26);

    if (!fast.length || !slow.length) return null;

    const offset = 26 - 12;

    const macd = [];

    for (let i = 0; i < slow.length; i++) {
        macd.push(fast[i + offset] - slow[i]);
    }

    const signal = calculateEMA(macd, 9);

    if (!signal.length) return null;

    return {
        macd: macd[macd.length - 1],
        signal: signal[signal.length - 1]
    };
}

function calculateBollinger(values, period = 20) {
    if (values.length < period) return null;

    const slice = values.slice(-period);

    const average = slice.reduce((sum, value) => sum + value, 0) / period;

    const variance = slice.reduce(
        (sum, value) => sum + Math.pow(value - average, 2),
        0
    ) / period;

    const deviation = Math.sqrt(variance);

    return {
        upper: average + deviation * 2,
        middle: average,
        lower: average - deviation * 2
    };
}

function updateIndicators() {
    if (!state.candles.length || !state.candleSeries) return;

    const closes = state.candles.map(item => item.close);

    const sma = calculateSMA(closes, 20);
    const ema = calculateEMA(closes, 20);

    state.smaSeries.setData(
        state.candles.slice(19).map((candle, index) => ({
            time: candle.time,
            value: sma[index]
        }))
    );

    state.emaSeries.setData(
        state.candles.slice(19).map((candle, index) => ({
            time: candle.time,
            value: ema[index]
        }))
    );

    const bb = state.candles.slice(19).map((candle, index) => {
        const values = closes.slice(0, index + 20);
        const result = calculateBollinger(values);

        return result ? {
            time: candle.time,
            upper: result.upper,
            middle: result.middle,
            lower: result.lower
        } : null;
    }).filter(Boolean);

    state.bbUpperSeries.setData(bb.map(item => ({
        time: item.time,
        value: item.upper
    })));

    state.bbMiddleSeries.setData(bb.map(item => ({
        time: item.time,
        value: item.middle
    })));

    state.bbLowerSeries.setData(bb.map(item => ({
        time: item.time,
        value: item.lower
    })));

    state.smaSeries.applyOptions({
        visible: state.indicators.sma
    });

    state.emaSeries.applyOptions({
        visible: state.indicators.ema
    });

    state.bbUpperSeries.applyOptions({
        visible: state.indicators.bb
    });

    state.bbMiddleSeries.applyOptions({
        visible: state.indicators.bb
    });

    state.bbLowerSeries.applyOptions({
        visible: state.indicators.bb
    });
}

function updateTechnicalStats() {
    const closes = state.candles.map(item => item.close);

    const rsi = calculateRSI(closes);
    const atr = calculateATR(state.candles);
    const macd = calculateMACD(closes);
    const ema = calculateEMA(closes, 20);

    setText("rsiValue", rsi === null ? "--" : rsi.toFixed(2));
    setText("atrValue", atr === null ? "--" : formatPrice(atr));
    setText("macdValue", macd ? mac.macd.toFixed(4) : "--");
    setText("emaValue", ema.length ? formatPrice(ema.at(-1)) : "--");

    setText("analyticsRSI", rsi === null ? "--" : rsi.toFixed(2));
    setText("analyticsATR", atr === null ? "--" : formatPrice(atr));
    setText("analyticsMACD", macd ? mac.macd.toFixed(4) : "--");
    setText("analyticsEMA", ema.length ? formatPrice(ema.at(-1)) : "--");
}

/* ================= COIN LIST ================= */

function renderCoinList() {
    const container = $("coinList");
    if (!container) return;

    const search = ($("marketSearch")?.value || "").toUpperCase();

    const items = state.marketData
        .filter(item => item.symbol.includes(search))
        .slice(0, 100);

    container.innerHTML = items.map(item => `
        <button
            class="coin-item ${item.symbol === state.currentSymbol ? "active" : ""}"
            data-symbol="${escapeHTML(item.symbol)}"
            type="button"
        >
            <span>${escapeHTML(item.symbol)}</span>
            <strong>$${formatPrice(item.lastPrice)}</strong>
        </button>
    `).join("");

    container.querySelectorAll("[data-symbol]").forEach(button => {
        button.addEventListener("click", () => {
            selectSymbol(button.dataset.symbol);
        });
    });
}

/* ================= SCANNER ================= */

function initializeScanner() {
    $("refreshScanner")?.addEventListener("click", loadScanner);
}

async function loadScanner() {
    if (state.scannerLoading) return;

    state.scannerLoading = true;

    const container = $("scannerTable");

    if (container) {
        container.innerHTML = `<tr><td colspan="6">Loading market data...</td></tr>`;
    }

    try {
        if (!state.marketData.length) {
            await loadMarketData();
        }

        const items = [...state.marketData]
            .sort((a, b) =>
                Math.abs(Number(b.priceChangePercent)) -
                Math.abs(Number(a.priceChangePercent))
            )
            .slice(0, 100);

        if (!container) return;

        container.innerHTML = items.map(item => {
            const change = Number(item.priceChangePercent);

            return `
                <tr>
                    <td><strong>${escapeHTML(item.symbol)}</strong></td>
                    <td>$${formatPrice(item.lastPrice)}</td>
                    <td class="${change >= 0 ? "positive" : "negative"}">
                        ${formatPercent(change)}
                    </td>
                    <td>$${formatPrice(item.highPrice)}</td>
                    <td>$${formatPrice(item.lowPrice)}</td>
                    <td>${formatCompact(item.quoteVolume)}</td>
                </tr>
            `;
        }).join("");

    } catch (error) {
        console.error("Scanner error:", error);

        if (container) {
            container.innerHTML = `
                <tr><td colspan="6">Unable to load market scanner.</td></tr>
            `;
        }
    } finally {
        state.scannerLoading = false;
    }
}

/* ================= ORDER BOOK ================= */

async function loadOrderBook() {
    try {
        const data = await apiRequest(
            `/depth?symbol=${encodeURIComponent(state.currentSymbol)}&limit=10`
        );

        const container = $("orderBook");
        if (!container) return;

        const asks = data.asks.slice(0, 5).reverse();
        const bids = data.bids.slice(0, 5);

        container.innerHTML = `
            <div class="order-book-side">
                <strong>ASKS</strong>
                ${asks.map(item => `
                    <div class="info-row">
                        <span class="negative">${formatPrice(item[0])}</span>
                        <span>${formatCompact(item[1])}</span>
                    </div>
                `).join("")}
            </div>

            <div class="order-book-side">
                <strong>BIDS</strong>
                ${bids.map(item => `
                    <div class="info-row">
                        <span class="positive">${formatPrice(item[0])}</span>
                        <span>${formatCompact(item[1])}</span>
                    </div>
                `).join("")}
            </div>
        `;

    } catch (error) {
        setText("orderBook", "Order book unavailable.");
    }
}

/* ================= RECENT TRADES ================= */

async function loadRecentTrades() {
    try {
        const trades = await apiRequest(
            `/trades?symbol=${encodeURIComponent(state.currentSymbol)}&limit=10`
        );

        const container = $("recentTrades");
        if (!container) return;

        container.innerHTML = trades.map(trade => `
            <div class="info-row">
                <span class="${trade.isBuyerMaker ? "negative" : "positive"}">
                    ${trade.isBuyerMaker ? "SELL" : "BUY"}
                </span>
                <strong>$${formatPrice(trade.price)}</strong>
                <span>${formatCompact(trade.qty)}</span>
            </div>
        `).join("");

    } catch (error) {
        setText("recentTrades", "Recent trades unavailable.");
    }
}

/* ================= WATCHLIST ================= */

function renderWatchlist() {
    const container = $("watchlistTable");
    if (!container) return;

    if (!state.watchlist.length) {
        container.innerHTML = `
            <tr><td colspan="4">Your watchlist is empty.</td></tr>
        `;
        return;
    }

    container.innerHTML = state.watchlist.map(symbol => {
        const item = state.marketData.find(row => row.symbol === symbol);

        return `
            <tr>
                <td><strong>${escapeHTML(symbol)}</strong></td>
                <td>${item ? "$" + formatPrice(item.lastPrice) : "--"}</td>
                <td>${item ? formatPercent(item.priceChangePercent) : "--"}</td>
                <td>
                    <button class="secondary-button" data-remove="${escapeHTML(symbol)}" type="button">
                        Remove
                    </button>
                    <button class="secondary-button" data-open="${escapeHTML(symbol)}" type="button">
                        Open
                    </button>
                </td>
            </tr>
        `;
    }).join("");

    container.querySelectorAll("[data-remove]").forEach(button => {
        button.addEventListener("click", async () => {
            state.watchlist = state.watchlist.filter(
                symbol => symbol !== button.dataset.remove
            );

            await saveCloudSettings();
            renderWatchlist();
        });
    });

    container.querySelectorAll("[data-open]").forEach(button => {
        button.addEventListener("click", () => {
            selectSymbol(button.dataset.open);
            navigateTo("charts");
        });
    });
}

/* ================= DRAWINGS ================= */

function undoDrawing() {
    state.drawings.pop();
    saveCloudSettings();
}

function clearDrawings() {
    if (!confirm("Clear saved drawings?")) return;

    state.drawings = [];
    saveCloudSettings();
}

/* ================= CHAT ================= */

function initializeChat() {
    $("chatForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        await sendChatMessage();
    });
}

async function loadChatMessages() {
    if (!state.user) return;

    const container = $("chatMessages");
    if (!container) return;

    try {
        const { data, error } = await supabase
            .from("chat_messages")
            .select("id,user_id,user_email,username,message,created_at")
            .order("created_at", { ascending: true })
            .limit(100);

        if (error) throw error;

        state.chatMessages = data || [];
        renderChatMessages();

        setText("chatConnectionStatus", "Connected");

    } catch (error) {
        console.error("Chat loading error:", error);

        setChatNotice(
            "Unable to load messages: " + error.message,
            "error"
        );

        setText("chatConnectionStatus", "Unavailable");
    }
}

function renderChatMessages() {
    const container = $("chatMessages");
    if (!container) return;

    if (!state.chatMessages.length) {
        container.innerHTML = `
            <div class="chat-placeholder">
                <h3>No messages yet</h3>
                <p>Start the conversation.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = state.chatMessages.map(item => {
        const own = item.user_id === state.user?.id;

        const username = item.username ||
            item.user_email ||
            "Community Member";

        const date = item.created_at
            ? new Date(item.created_at).toLocaleString()
            : "";

        return `
            <div class="chat-message ${own ? "own" : ""}">
                <div class="chat-message-header">
                    <strong>${escapeHTML(username)}</strong>
                    <small>${escapeHTML(date)}</small>
                </div>
                <p>${escapeHTML(item.message)}</p>
            </div>
        `;
    }).join("");

    container.scrollTop = container.scrollHeight;
}

async function sendChatMessage() {
    if (!state.user) {
        setChatNotice("Please sign in first.", "error");
        return;
    }

    const input = $("chatInput");
    const button = $("chatSendButton");

    const message = input?.value.trim();

    if (!message) return;

    if (message.length > 1000) {
        setChatNotice("Maximum message length is 1000 characters.", "error");
        return;
    }

    if (button) button.disabled = true;

    try {
        const username = state.user.user_metadata?.full_name ||
            state.user.user_metadata?.name ||
            state.user.email?.split("@")[0] ||
            "Community Member";

        const payload = {
            user_id: state.user.id,
            user_email: state.user.email || null,
            username: username,
            message: message
        };

        const { data, error } = await supabase
            .from("chat_messages")
            .insert(payload)
            .select("id,user_id,user_email,username,message,created_at")
            .single();

        if (error) throw error;

        if (data) {
            addChatMessage(data);
        }

        if (input) input.value = "";

        setChatNotice("Message sent.", "success");

    } catch (error) {
        console.error("Chat send error:", error);

        setChatNotice(
            "Message could not be sent: " + error.message,
            "error"
        );
    } finally {
        if (button) button.disabled = false;
    }
}

function addChatMessage(message) {
    if (!message?.id) return;

    const exists = state.chatMessages.some(
        item => String(item.id) === String(message.id)
    );

    if (exists) return;

    state.chatMessages.push(message);

    if (state.chatMessages.length > 200) {
        state.chatMessages.shift();
    }

    renderChatMessages();
}

function subscribeToChat() {
    if (!state.user) return;

    if (state.realtimeChannel) {
        supabase.removeChannel(state.realtimeChannel);
    }

    state.realtimeChannel = supabase
        .channel("riteil-community-chat")
        .on(
            "postgres_changes",
            {
                event: "INSERT",
                schema: "public",
                table: "chat_messages"
            },
            payload => {
                addChatMessage(payload.new);
            }
        )
        .subscribe(status => {
            if (status === "SUBSCRIBED") {
                setText("chatConnectionStatus", "Live");
            } else if (status === "CHANNEL_ERROR") {
                setText("chatConnectionStatus", "Connection error");
            } else {
                setText("chatConnectionStatus", status);
            }
        });
}

/* ================= CLOUD SETTINGS ================= */

async function loadCloudSettings() {
    if (!state.user) return;

    try {
        const { data, error } = await supabase
            .from("user_data")
            .select("*")
            .eq("user_id", state.user.id)
            .maybeSingle();

        if (error) throw error;

        if (data) {
            state.cloudSettings = data.settings || {};

            state.watchlist = Array.isArray(
                state.cloudSettings.watchlist
            ) ? state.cloudSettings.watchlist : state.watchlist;

            state.drawings = Array.isArray(data.drawings)
                ? data.drawings
                : [];

            const theme = state.cloudSettings.theme || "dark";

            applyTheme(theme);

            if ($("themeSelect")) {
                $("themeSelect").value = theme;
            }
        }

        setSaveStatus("Cloud sync ready");

    } catch (error) {
        console.error("Cloud settings loading error:", error);
        setSaveStatus("Cloud sync unavailable");
    }
}

async function saveCloudSettings() {
    if (!state.user) return;

    try {
        setSaveStatus("Saving...");

        const settings = {
            ...state.cloudSettings,
            watchlist: state.watchlist,
            theme: $("themeSelect")?.value || "dark"
        };

        const record = {
            user_id: state.user.id,
            settings,
            drawings: state.drawings,
            updated_at: new Date().toISOString()
        };

        const { error } = await supabase
            .from("user_data")
            .upsert(record, {
                onConflict: "user_id"
            });

        if (error) throw error;

        state.cloudSettings = settings;

        setSaveStatus("Saved successfully");

    } catch (error) {
        console.error("Cloud save error:", error);
        setSaveStatus("Save failed: " + error.message);
    }
}

/* ================= PROFILE SETTINGS ================= */

function initializeProfileSettings() {
    $("themeSelect")?.addEventListener("change", async event => {
        applyTheme(event.target.value);
        await saveCloudSettings();
    });
}

function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
}

/* ================= APPLICATION INTERVALS ================= */

function startApplicationIntervals() {
    stopApplicationIntervals();

    state.intervals.push(
        setInterval(updateDashboard, 30000)
    );

    state.intervals.push(
        setInterval(loadMarketData, 60000)
    );

    state.intervals.push(
        setInterval(() => {
            if (state.currentPage === "charts") {
                loadOrderBook();
                loadRecentTrades();
            }
        }, 15000)
    );
}

function stopApplicationIntervals() {
    state.intervals.forEach(clearInterval);
    state.intervals = [];
}

/* ================= CHART PAGE EVENTS ================= */

const originalSelectSymbol = selectSymbol;

selectSymbol = async function(symbol) {
    await originalSelectSymbol(symbol);

    if (state.currentPage === "charts") {
        loadOrderBook();
        loadRecentTrades();
    }
};

/* ================= GLOBAL ERROR HANDLING ================= */

window.addEventListener("error", event => {
    console.error("Application error:", event.error || event.message);
});

window.addEventListener("unhandledrejection", event => {
    console.error("Unhandled promise rejection:", event.reason);
});

/* ================= END ================= */

console.log(
    `%cRITEIL TRADING V${VERSION} INITIALIZED`,
    "color:#16c784;font-weight:bold;font-size:14px"
);
