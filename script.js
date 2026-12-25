
// ==========================================
// RITEIL TRADING V3.2
// Lightweight Charts 4.2.3
// ==========================================

const BINANCE_API = "https://data-api.binance.vision/api/v3/klines";
const TWELVE_DATA_API = "https://api.twelvedata.com/time_series";

// ВСТАВЬ СВОЙ НОВЫЙ КЛЮЧ МЕЖДУ КАВЫЧКАМИ
const TWELVE_DATA_KEY = "";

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

const chartElement = document.getElementById("chart");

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

        button.innerHTML = `
            <span class="coin-left">
                <span class="coin-name">${coin.name}</span>
                <span class="coin-symbol">${coin.short}</span>
            </span>
            <span class="coin-price">›</span>
        `;

        button.onclick = () => {
            currentCoin = coin;
            renderCoins();
            loadMarket();
        };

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
// ЗАГРУЗКА BINANCE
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
// ЗАГРУЗКА XAU/USD
// ==========================================

async function loadGold() {
    if (!TWELVE_DATA_KEY ||
        TWELVE_DATA_KEY === "ВСТАВЬ_НОВЫЙ_КЛЮЧ_СЮДА") {
        throw new Error("Добавь API-ключ Twelve Data в script.js.");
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

    const result = data.values.map(item => {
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

    if (!result.length) {
        throw new Error("История свечей XAU/USD пустая.");
    }

    return result;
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
// РИСОВАНИЕ
// ==========================================

function storageKey() {
    return "riteil_drawings_" +
        currentCoin.symbol + "_" + currentInterval;
}

function saveDrawings() {
    try {
        localStorage.setItem(
            storageKey(),
            JSON.stringify(drawings)
        );
    } catch (error) {
        console.warn("Не удалось сохранить рисунки", error);
    }
}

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

function restoreDrawings() {
    clearDrawingSeries();

    try {
        const saved = JSON.parse(
            localStorage.getItem(storageKey()) || "[]"
        );

        drawings = Array.isArray(saved) ? saved : [];

        drawings.forEach(drawSavedItem);

    } catch (error) {
        drawings = [];
        console.warn("Ошибка загрузки рисунков", error);
    }
}

function finishDrawing(item) {
    drawings.push(item);
    drawSavedItem(item);
    saveDrawings();
}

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
        "Рисунок добавлен. Он сохранён в этом браузере.";
});

// ==========================================
// UNDO И CLEAR
// ==========================================

document.getElementById("undoButton").addEventListener("click", () => {
    if (!drawings.length) return;

    drawings.pop();
    saveDrawings();
    restoreDrawings();
});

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
});

// ==========================================
// ИЗМЕНЕНИЕ РАЗМЕРА ОКНА
// ==========================================

if (window.ResizeObserver) {
    new ResizeObserver(() => {
        chart.applyOptions({
            width: chartElement.clientWidth
        });
    }).observe(chartElement);
}

// ==========================================
// ЗАПУСК
// ==========================================

renderCoins();
loadMarket();
setTool("cursor");
