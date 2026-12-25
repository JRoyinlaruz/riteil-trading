"use strict";

// ==========================================
// RITEIL TRADING V4.0
// SUPABASE + GOOGLE AUTHENTICATION
// ==========================================

const BINANCE_API = "https://data-api.binance.vision/api/v3/klines";
const TWELVE_DATA_API = "https://api.twelvedata.com/time_series";
const TWELVE_DATA_KEY = "";

// Supabase: используем только Publishable Key.
// Secret Key никогда не помещай в браузерный код.
const SUPABASE_URL = "https://avnbuowbqnezslwercvo.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_bCy1Ze8u_PjeaYabAUvRPQ_zvT1v-YP";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
        }
    }
);

// ==========================================
// СОСТОЯНИЕ ПРИЛОЖЕНИЯ
// ==========================================

const coins = [
    { symbol: "BTCUSDT", name: "Bitcoin", short: "BTC", provider: "binance" },
    { symbol: "ETHUSDT", name: "Ethereum", short: "ETH", provider: "binance" },
    { symbol: "SOLUSDT", name: "Solana", short: "SOL", provider: "binance" },
    { symbol: "BNBUSDT", name: "BNB", short: "BNB", provider: "binance" },
    { symbol: "XRPUSDT", name: "XRP", short: "XRP", provider: "binance" },
    { symbol: "XAU/USD", name: "Gold", short: "XAU/USD", provider: "twelvedata" }
];

let currentCoin = coins[0];
let currentInterval = "15m";
let candles = [];
let showSMA = false;
let refreshTimer = null;

let activeTool = "cursor";
let drawingStart = null;
let drawings = [];
let drawingSeries = [];

let currentUser = null;
let cloudLoaded = false;
let cloudSaveQueue = Promise.resolve();

let cloudData = {
    drawings: {},
    settings: {}
};

// ==========================================
// ЭЛЕМЕНТЫ
// ==========================================

const authScreen = document.getElementById("authScreen");
const appShell = document.getElementById("appShell");
const authMessage = document.getElementById("authMessage");
const googleLoginButton = document.getElementById("googleLoginButton");

const chartElement = document.getElementById("chart");

// ==========================================
// АВТОРИЗАЦИЯ GOOGLE
// ==========================================

googleLoginButton.addEventListener("click", async () => {
    googleLoginButton.disabled = true;
    authMessage.textContent = "Переход к авторизации Google...";

    try {
        const redirectUrl =
            window.location.origin + window.location.pathname;

        const { error } = await supabaseClient.auth.signInWithOAuth({
            provider: "google",
            options: {
                redirectTo: redirectUrl
            }
        });

        if (error) throw error;

    } catch (error) {
        console.error("Google login error:", error);
        authMessage.textContent =
            "Ошибка входа: " + error.message;
        googleLoginButton.disabled = false;
    }
});

// ==========================================
// ВЫХОД
// ==========================================

document.getElementById("logoutButton").addEventListener("click", async () => {
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
        console.error("Logout error:", error);
        alert("Не удалось выйти: " + error.message);
    }
});

// ==========================================
// ОБРАБОТКА СЕССИИ
// ==========================================

supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
        currentUser = null;
        cloudLoaded = false;
        appShell.hidden = true;
        authScreen.hidden = false;
        authMessage.textContent = "Вы вышли из аккаунта.";
        return;
    }

    if (session && session.user) {
        currentUser = session.user;

        // Запускаем обработку после завершения auth callback.
        setTimeout(() => {
            openApplication(session.user);
        }, 0);
    }
});

// ==========================================
// ЗАПУСК ПРИЛОЖЕНИЯ ПОСЛЕ ВХОДА
// ==========================================

let openingApplication = false;

async function openApplication(user) {
    if (openingApplication) return;

    openingApplication = true;

    try {
        currentUser = user;

        authScreen.hidden = true;
        appShell.hidden = false;

        document.getElementById("userEmail").textContent =
            user.email || "Google user";

        await loadCloudData();

        const savedSymbol = cloudData.settings.symbol;
        const savedInterval = cloudData.settings.interval;

        if (savedSymbol) {
            const foundCoin = coins.find(
                coin => coin.symbol === savedSymbol
            );

            if (foundCoin) currentCoin = foundCoin;
        }

        if (savedInterval &&
            ["1m", "5m", "15m", "1h", "4h", "1d"].includes(savedInterval)) {
            currentInterval = savedInterval;
        }

        showSMA = cloudData.settings.showSMA === true;

        document.querySelectorAll("[data-interval]").forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.interval === currentInterval
            );
        });

        document.getElementById("smaState").textContent =
            showSMA ? "ON" : "OFF";

        renderCoins();

        // Приложение было скрыто до авторизации.
        // Поэтому сначала обновляем размер графика.
        setTimeout(async () => {
            chart.applyOptions({
                width: chartElement.clientWidth
            });

            await loadMarket();
        }, 100);

    } catch (error) {
        console.error("Application startup error:", error);
        authMessage.textContent =
            "Не удалось загрузить приложение: " + error.message;
    } finally {
        openingApplication = false;
    }
}

// ==========================================
// ОБЛАЧНАЯ ЗАГРУЗКА SUPABASE
// ==========================================

async function loadCloudData() {
    if (!currentUser) return;

    cloudLoaded = false;

    const { data, error } = await supabaseClient
        .from("user_data")
        .select("drawings, settings")
        .eq("user_id", currentUser.id)
        .maybeSingle();

    if (error) {
        console.error("Cloud load error:", error);
        throw error;
    }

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

// ==========================================
// ОБЛАЧНОЕ СОХРАНЕНИЕ
// ==========================================

async function saveCloudData() {
    if (!currentUser || !cloudLoaded) return;

    cloudSaveQueue = cloudSaveQueue
        .catch(() => {})
        .then(async () => {
            const payload = {
                user_id: currentUser.id,
                drawings: JSON.parse(JSON.stringify(cloudData.drawings)),
                settings: { ...cloudData.settings },
                updated_at: new Date().toISOString()
            };

            const { error } = await supabaseClient
                .from("user_data")
                .upsert(payload, {
                    onConflict: "user_id"
                });

            if (error) throw error;
        });

    try {
        await cloudSaveQueue;
    } catch (error) {
        console.error("Cloud save error:", error);
    }
}

// ==========================================
// СОХРАНЕНИЕ НАСТРОЕК
// ==========================================

function saveSettings() {
    if (!cloudLoaded) return;

    cloudData.settings = {
        ...cloudData.settings,
        symbol: currentCoin.symbol,
        interval: currentInterval,
        showSMA: showSMA
    };

    saveCloudData();
}

// ==========================================
// ГРАФИК
// ==========================================

const chart = LightweightCharts.createChart(chartElement, {
    width: chartElement.clientWidth,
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

const candleSeries = chart.addCandlestickSeries({
    upColor: "#20c997",
    downColor: "#f06c76",
    borderUpColor: "#20c997",
    borderDownColor: "#f06c76",
    wickUpColor: "#20c997",
    wickDownColor: "#f06c76"
});

const volumeSeries = chart.addHistogramSeries({
    priceFormat: { type: "volume" },
    priceScaleId: "",
    scaleMargins: {
        top: 0.82,
        bottom: 0
    }
});

const smaSeries = chart.addLineSeries({
    color: "#f5c451",
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: false
});

// ==========================================
// СПИСОК ИНСТРУМЕНТОВ
// ==========================================

function renderCoins() {
    const list = document.getElementById("coinList");
    list.innerHTML = "";

    coins.forEach(coin => {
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

        button.addEventListener("click", () => {
            currentCoin = coin;
            renderCoins();
            saveSettings();
            loadMarket();
        });

        list.appendChild(button);
    });
}

// ==========================================
// ФОРМАТИРОВАНИЕ
// ==========================================

function formatPrice(value) {
    return Number(value).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 6
    });
}

function getIntervalForTwelveData(interval) {
    const map = {
        "1m": "1min",
        "5m": "5min",
        "15m": "15min",
        "1h": "1h",
        "4h": "4h",
        "1d": "1day"
    };

    return map[interval] || "15min";
}

// ==========================================
// BINANCE
// ==========================================

async function loadBinance() {
    const url =
        `${BINANCE_API}?symbol=${currentCoin.symbol}` +
        `&interval=${currentInterval}&limit=300`;

    const response = await fetch(url);

    if (!response.ok) {
        throw new Error("Binance API error: " + response.status);
    }

    const data = await response.json();

    return data.map(item => ({
        time: Math.floor(Number(item[0]) / 1000),
        open: Number(item[1]),
        high: Number(item[2]),
        low: Number(item[3]),
        close: Number(item[4]),
        volume: Number(item[5])
    }));
}

// ==========================================
// XAU/USD
// ==========================================

async function loadGold() {
    if (!TWELVE_DATA_KEY) {
        throw new Error(
            "Для XAU/USD нужен отдельный API-ключ Twelve Data."
        );
    }

    const interval = getIntervalForTwelveData(currentInterval);

    const params = new URLSearchParams({
        symbol: "XAU/USD",
        interval: interval,
        outputsize: "300",
        timezone: "UTC",
        apikey: TWELVE_DATA_KEY
    });

    const response = await fetch(
        `${TWELVE_DATA_API}?${params.toString()}`
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error("Twelve Data HTTP error: " + response.status);
    }

    if (data.status === "error" || !Array.isArray(data.values)) {
        throw new Error(
            data.message || "Twelve Data не вернул свечи XAU/USD."
        );
    }

    return data.values.map(item => {
        const timestamp = Date.parse(
            item.datetime.replace(" ", "T") + "Z"
        );

        return {
            time: Math.floor(timestamp / 1000),
            open: Number(item.open),
            high: Number(item.high),
            low: Number(item.low),
            close: Number(item.close),
            volume: Number(item.volume || 0)
        };
    }).filter(candle =>
        Number.isFinite(candle.time) &&
        Number.isFinite(candle.open) &&
        Number.isFinite(candle.high) &&
        Number.isFinite(candle.low) &&
        Number.isFinite(candle.close)
    ).sort((a, b) => a.time - b.time);
}

// ==========================================
// ЗАГРУЗКА РЫНКА
// ==========================================

async function loadMarket() {
    clearInterval(refreshTimer);

    candles = [];
    clearDrawingSeries();
    drawingStart = null;

    document.getElementById("chartStatus").textContent = "Loading...";
    document.getElementById("chartError").textContent = "";

    document.getElementById("assetName").textContent =
        currentCoin.name +
        (currentCoin.provider === "twelvedata" ? " / USD" : " / USDT");

    document.getElementById("assetSymbol").textContent =
        currentCoin.symbol + " · " +
        (currentCoin.provider === "binance" ? "Binance" : "Twelve Data");

    try {
        if (currentCoin.provider === "binance") {
            candles = await loadBinance();
        } else {
            candles = await loadGold();
        }

        if (!candles.length) {
            throw new Error("Нет доступных свечей.");
        }

        updateChart();
        updateInformation();

        chart.timeScale().fitContent();

        document.getElementById("chartStatus").textContent =
            "Connected · " +
            (currentCoin.provider === "binance" ? "Binance" : "Twelve Data");

        restoreDrawings();

        if (currentCoin.provider === "binance") {
            refreshTimer = setInterval(refreshLatestCandle, 10000);
        }

    } catch (error) {
        console.error(error);

        document.getElementById("chartStatus").textContent =
            "Connection error";

        document.getElementById("chartError").textContent =
            error.message;
    }
}

// ==========================================
// ПОСТРОЕНИЕ ГРАФИКА
// ==========================================

function updateChart() {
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

    updateSMA();
}

// ==========================================
// SMA 20
// ==========================================

function updateSMA() {
    if (!showSMA) {
        smaSeries.setData([]);
        return;
    }

    const result = [];

    for (let i = 19; i < candles.length; i++) {
        let sum = 0;

        for (let j = i - 19; j <= i; j++) {
            sum += candles[j].close;
        }

        result.push({
            time: candles[i].time,
            value: sum / 20
        });
    }

    smaSeries.setData(result);
}

// ==========================================
// ОБНОВЛЕНИЕ BINANCE
// ==========================================

async function refreshLatestCandle() {
    if (currentCoin.provider !== "binance") return;

    try {
        const url =
            `${BINANCE_API}?symbol=${currentCoin.symbol}` +
            `&interval=${currentInterval}&limit=1`;

        const response = await fetch(url);

        if (!response.ok) return;

        const data = await response.json();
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

        if (!last || candle.time > last.time) {
            candles.push(candle);
            if (candles.length > 300) candles.shift();
        } else if (candle.time === last.time) {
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

        updateSMA();
        updateInformation();

    } catch (error) {
        console.log("Refresh error:", error);
    }
}

// ==========================================
// ИНФОРМАЦИЯ О РЫНКЕ
// ==========================================

function updateInformation() {
    if (!candles.length) return;

    const last = candles[candles.length - 1];

    document.getElementById("currentPrice").textContent =
        "$" + formatPrice(last.close);

    const change = ((last.close - last.open) / last.open) * 100;

    const changeElement = document.getElementById("priceChange");

    changeElement.textContent =
        (change >= 0 ? "+" : "") + change.toFixed(2) + "%";

    changeElement.className =
        "price-change " + (change < 0 ? "negative" : "");

    document.getElementById("openPrice").textContent =
        "$" + formatPrice(last.open);

    document.getElementById("highPrice").textContent =
        "$" + formatPrice(last.high);

    document.getElementById("lowPrice").textContent =
        "$" + formatPrice(last.low);

    document.getElementById("volume").textContent =
        last.volume.toLocaleString("en-US", {
            maximumFractionDigits: 2
        });
}

// ==========================================
// РИСУНКИ: КЛЮЧ ДЛЯ КАЖДОЙ ПАРЫ И ТАЙМФРЕЙМА
// ==========================================

function storageKey() {
    return currentCoin.symbol + "_" + currentInterval;
}

function saveDrawings() {
    if (!cloudLoaded) return;

    cloudData.drawings[storageKey()] =
        JSON.parse(JSON.stringify(drawings));

    saveCloudData();
}

// ==========================================
// ОТРИСОВКА РИСУНКОВ
// ==========================================

function clearDrawingSeries() {
    drawingSeries.forEach(series => {
        try {
            chart.removeSeries(series);
        } catch (error) {
            console.warn(error);
        }
    });

    drawingSeries = [];
}

function addLine(points, color = "#f5c451", width = 2) {
    const series = chart.addLineSeries({
        color,
        lineWidth: width,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false
    });

    series.setData(points);
    drawingSeries.push(series);

    return series;
}

function drawSavedItem(item) {
    if (item.type === "horizontal") {
        addLine([
            { time: item.time1, value: item.price },
            { time: item.time2, value: item.price }
        ], item.color, 2);
    }

    if (item.type === "vertical") {
        addLine([
            { time: item.time, value: item.price1 },
            { time: item.time, value: item.price2 }
        ], item.color, 2);
    }

    if (item.type === "trend") {
        addLine([
            { time: item.time1, value: item.price1 },
            { time: item.time2, value: item.price2 }
        ], item.color, 2);
    }

    if (item.type === "rectangle") {
        const left = Math.min(item.time1, item.time2);
        const right = Math.max(item.time1, item.time2);
        const top = Math.max(item.price1, item.price2);
        const bottom = Math.min(item.price1, item.price2);

        addLine([
            { time: left, value: top },
            { time: right, value: top }
        ], item.color, 2);

        addLine([
            { time: left, value: bottom },
            { time: right, value: bottom }
        ], item.color, 2);

        addLine([
            { time: left, value: top },
            { time: left, value: bottom }
        ], item.color, 2);

        addLine([
            { time: right, value: top },
            { time: right, value: bottom }
        ], item.color, 2);
    }
}

// ==========================================
// ВОССТАНОВЛЕНИЕ РИСУНКОВ ИЗ SUPABASE
// ==========================================

function restoreDrawings() {
    clearDrawingSeries();

    const saved = cloudData.drawings[storageKey()];

    drawings = Array.isArray(saved) ? saved : [];

    drawings.forEach(drawSavedItem);
}

function finishDrawing(item) {
    drawings.push(item);
    drawSavedItem(item);
    saveDrawings();
}

// ==========================================
// КООРДИНАТЫ ГРАФИКА
// ==========================================

function getChartPoint(param) {
    if (!param || !param.point || !param.time) return null;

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

// ==========================================
// ИНСТРУМЕНТЫ РИСОВАНИЯ
// ==========================================

function setTool(tool) {
    activeTool = tool;
    drawingStart = null;

    document.querySelectorAll("[data-tool]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.tool === tool
        );
    });

    const hints = {
        cursor: "Режим курсора: двигай график, используй масштабирование.",
        trend: "Трендовая линия: нажми на первую точку, затем на вторую.",
        horizontal: "Горизонтальный уровень: нажми на нужную цену.",
        vertical: "Вертикальная линия: нажми на нужное время.",
        rectangle: "Прямоугольник: нажми на две противоположные точки."
    };

    document.getElementById("drawingHint").textContent = hints[tool];
}

document.querySelectorAll("[data-tool]").forEach(button => {
    button.addEventListener("click", () => {
        setTool(button.dataset.tool);
    });
});

chart.subscribeClick(param => {
    if (activeTool === "cursor") return;
    if (!cloudLoaded) return;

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

        document.getElementById("drawingHint").textContent =
            "Первая точка установлена. Нажми на вторую точку.";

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

    document.getElementById("drawingHint").textContent =
        "Рисунок добавлен и сохранён в облаке.";
});

// ==========================================
// UNDO
// ==========================================

document.getElementById("undoButton").addEventListener("click", () => {
    if (!drawings.length) return;

    drawings.pop();
    saveDrawings();
    restoreDrawings();
});

// ==========================================
// CLEAR
// ==========================================

document.getElementById("clearButton").addEventListener("click", () => {
    if (!drawings.length) return;

    const confirmed = confirm(
        "Удалить все рисунки на этом инструменте и таймфрейме?"
    );

    if (!confirmed) return;

    drawings = [];
    saveDrawings();
    clearDrawingSeries();
});

// ==========================================
// ТАЙМФРЕЙМЫ
// ==========================================

document.querySelectorAll("[data-interval]").forEach(button => {
    button.addEventListener("click", () => {
        document.querySelectorAll("[data-interval]").forEach(b => {
            b.classList.remove("active");
        });

        button.classList.add("active");
        currentInterval = button.dataset.interval;

        saveSettings();
        loadMarket();
    });
});

// ==========================================
// SMA
// ==========================================

document.getElementById("smaButton").addEventListener("click", () => {
    showSMA = !showSMA;

    document.getElementById("smaState").textContent =
        showSMA ? "ON" : "OFF";

    updateSMA();
    saveSettings();
});

// ==========================================
// РАЗМЕР ОКНА
// ==========================================

if (window.ResizeObserver) {
    new ResizeObserver(() => {
        if (!appShell.hidden) {
            chart.applyOptions({
                width: chartElement.clientWidth
            });
        }
    }).observe(chartElement);
}

// ==========================================
// ПЕРВИЧНАЯ ПРОВЕРКА СЕССИИ
// ==========================================

async function checkExistingSession() {
    try {
        const { data, error } =
            await supabaseClient.auth.getSession();

        if (error) throw error;

        if (data.session && data.session.user) {
            await openApplication(data.session.user);
        } else {
            authScreen.hidden = false;
            appShell.hidden = true;
        }

    } catch (error) {
        console.error("Session check error:", error);
        authMessage.textContent =
            "Не удалось проверить вход: " + error.message;
    }
}

checkExistingSession();

setTool("cursor");
loadMarket();
setTool("cursor");
