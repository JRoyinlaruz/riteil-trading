
"use strict";

(() => {
    const CONFIG = {
        SUPABASE_URL: "https://avnbuowbqnezslwercvo.supabase.co",
        SUPABASE_KEY: "sb_publishable_bCy1Ze8u_PjeaYabAUvRPQ_zvT1v-YP",
        BINANCE_API: "https://data-api.binance.vision/api/v3",
        DEFAULT_SYMBOL: "BTCUSDT",
        DEFAULT_INTERVAL: "1m",
        WATCHLIST: ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "ADAUSDT"],
        REFRESH_INTERVAL: 30000
    };

    const state = {
        user: null,
        session: null,
        currentPage: "dashboard",
        symbol: CONFIG.DEFAULT_SYMBOL,
        interval: CONFIG.DEFAULT_INTERVAL,
        watchlist: ["BTCUSDT", "ETHUSDT"],
        marketData: [],
        mainChart: null,
        dashboardChart: null,
        candleSeries: null,
        dashboardSeries: null,
        smaSeries: null,
        emaSeries: null,
        bollingerUpper: null,
        bollingerLower: null,
        rsiChart: null,
        macdChart: null,
        marketTimer: null,
        clockTimer: null,
        realtimeChannel: null,
        chatSubscription: null,
        initialized: false,
        chartLoading: false,
        theme: "dark"
    };

    let db = null;

    const $ = id => document.getElementById(id);

    function setText(id, value) {
        const element = $(id);
        if (element) element.textContent = value;
    }

    function setHTML(id, value) {
        const element = $(id);
        if (element) element.innerHTML = value;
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

    function showMessage(message, type = "info") {
        const element = $("authMessage");
        if (!element) return;

        element.textContent = message;
        element.className = `auth-message ${type}`;
        element.style.display = "block";
    }

    function setStatus(message, connected = true) {
        setText("connectionStatus", message);

        const dot = $("connectionDot");
        if (dot) {
            dot.classList.toggle("offline", !connected);
        }
    }

    function setSaveStatus(message) {
        setText("saveStatus", message);
    }

    function setLoading(button, loading, text = "Загрузка...") {
        if (!button) return;

        if (loading) {
            button.dataset.originalText = button.textContent;
            button.disabled = true;
            button.textContent = text;
        } else {
            button.disabled = false;
            if (button.dataset.originalText) {
                button.textContent = button.dataset.originalText;
                delete button.dataset.originalText;
            }
        }
    }

    // --------------------------------------------------
    // INITIALIZATION
    // --------------------------------------------------

    async function init() {
        if (state.initialized) return;
        state.initialized = true;

        bindNavigation();
        bindAuthentication();
        bindCharts();
        bindWatchlist();
        bindScanner();
        bindChat();
        bindSettings();
        bindMarketControls();

        startClock();

        if (!window.supabase) {
            setStatus("Supabase недоступен", false);
            showAuthScreen();
            return;
        }

        try {
            db = window.supabase.createClient(
                CONFIG.SUPABASE_URL,
                CONFIG.SUPABASE_KEY
            );

            const { data, error } = await db.auth.getSession();

            if (error) throw error;

            if (data.session) {
                await openApplication(data.session);
            } else {
                showAuthScreen();
            }

            db.auth.onAuthStateChange(async (event, session) => {
                if (event === "SIGNED_IN" && session) {
                    await openApplication(session);
                }

                if (event === "SIGNED_OUT") {
                    closeApplication();
                }
            });

            loadPublicMarket();

        } catch (error) {
            console.error("Initialization error:", error);
            setStatus("Ошибка подключения", false);
            showAuthScreen();
        }
    }

    // --------------------------------------------------
    // AUTHENTICATION
    // --------------------------------------------------

    function showAuthScreen() {
        const auth = $("authScreen");
        const app = $("appShell");

        if (auth) auth.style.display = "flex";
        if (app) app.style.display = "none";
    }

    async function openApplication(session) {
        if (!session?.user) return;

        state.session = session;
        state.user = session.user;

        const auth = $("authScreen");
        const app = $("appShell");

        if (auth) auth.style.display = "none";
        if (app) app.style.display = "flex";

        setText("userEmail", state.user.email || "Пользователь");
        setText("profileEmail", state.user.email || "—");

        setStatus("Подключено", true);

        await loadSettings();
        renderWatchlist();
        navigateTo("dashboard");

        await loadDashboard();
        await loadChat();

        subscribeChat();
        startMarketRefresh();
    }

    function closeApplication() {
        state.user = null;
        state.session = null;

        if (state.marketTimer) {
            clearInterval(state.marketTimer);
            state.marketTimer = null;
        }

        if (state.chatSubscription && db) {
            db.removeChannel(state.chatSubscription);
            state.chatSubscription = null;
        }

        if (state.realtimeChannel && db) {
            db.removeChannel(state.realtimeChannel);
            state.realtimeChannel = null;
        }

        showAuthScreen();
        setStatus("Не подключено", false);
    }

    function bindAuthentication() {
        const button = $("googleLoginButton");

        if (button) {
            button.addEventListener("click", async () => {
                if (!db) {
                    showMessage("Сервис авторизации недоступен", "error");
                    return;
                }

                setLoading(button, true, "Подключение...");

                try {
                    const { error } = await db.auth.signInWithOAuth({
                        provider: "google",
                        options: {
                            redirectTo: window.location.origin +
                                window.location.pathname
                        }
                    });

                    if (error) throw error;

                } catch (error) {
                    console.error("Google login error:", error);
                    showMessage("Не удалось выполнить вход через Google", "error");
                    setLoading(button, false);
                }
            });
        }

        const logout = $("logoutButton");

        if (logout) {
            logout.addEventListener("click", async () => {
                if (!db) return;

                try {
                    await db.auth.signOut();
                    closeApplication();
                } catch (error) {
                    console.error("Logout error:", error);
                }
            });
        }
    }

    // --------------------------------------------------
    // NAVIGATION
    // --------------------------------------------------

    function bindNavigation() {
        document.querySelectorAll("[data-page]").forEach(button => {
            button.addEventListener("click", () => {
                navigateTo(button.dataset.page);
            });
        });
    }

    function navigateTo(page) {
        const validPages = [
            "dashboard",
            "charts",
            "scanner",
            "watchlist",
            "orderbook",
            "market",
            "chat",
            "settings"
        ];

        if (!validPages.includes(page)) return;

        state.currentPage = page;

        document.querySelectorAll(".page").forEach(element => {
            element.classList.remove("active");
        });

        const target = $(`${page}Page`);
        if (target) target.classList.add("active");

        document.querySelectorAll("[data-page]").forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.page === page
            );
        });

        const titles = {
            dashboard: "Панель управления",
            charts: "Графики",
            scanner: "Сканер рынка",
            watchlist: "Избранное",
            orderbook: "Стакан заявок",
            market: "Рынок",
            chat: "Чат сообщества",
            settings: "Настройки"
        };

        setText("pageTitle", titles[page] || "RITEIL TRADING");

        if (page === "charts") loadMainChart();
        if (page === "scanner") loadScanner();
        if (page === "market") loadMarketTable();
        if (page === "watchlist") renderWatchlist();
        if (page === "orderbook") loadOrderBook();
    }

    // --------------------------------------------------
    // BINANCE API
    // --------------------------------------------------

    async function api(endpoint, params = {}) {
        const url = new URL(CONFIG.BINANCE_API + endpoint);

        Object.entries(params).forEach(([key, value]) => {
            url.searchParams.set(key, value);
        });

        const response = await fetch(url.toString(), {
            headers: { "Accept": "application/json" }
        });

        if (!response.ok) {
            throw new Error(`Binance API: ${response.status}`);
        }

        return response.json();
    }

    async function getTicker(symbol) {
        return api("/ticker/24hr", { symbol });
    }

    async function getKlines(symbol, interval, limit = 200) {
        return api("/klines", {
            symbol,
            interval,
            limit
        });
    }

    // --------------------------------------------------
    // PUBLIC MARKET
    // --------------------------------------------------

    async function loadPublicMarket() {
        try {
            const [btc, eth] = await Promise.all([
                getTicker("BTCUSDT"),
                getTicker("ETHUSDT")
            ]);

            setText("btcPrice", `$${formatPrice(btc.lastPrice)}`);
            setText("btcChange", formatPercent(btc.priceChangePercent));

            setText("ethPrice", `$${formatPrice(eth.lastPrice)}`);
            setText("ethChange", formatPercent(eth.priceChangePercent));

            setText("marketStatus", "Онлайн");
            setStatus("Рынок обновлён", true);

        } catch (error) {
            console.error("Public market error:", error);
            setStatus("Ошибка получения рынка", false);
        }
    }

    function startMarketRefresh() {
        if (state.marketTimer) {
            clearInterval(state.marketTimer);
        }

        state.marketTimer = setInterval(() => {
            loadPublicMarket();

            if (state.currentPage === "dashboard") {
                loadDashboard();
            }

            if (state.currentPage === "market") {
                loadMarketTable();
            }
        }, CONFIG.REFRESH_INTERVAL);
    }

    // --------------------------------------------------
    // DASHBOARD
    // --------------------------------------------------

    async function loadDashboard() {
        try {
            const [ticker, klines] = await Promise.all([
                getTicker("BTCUSDT"),
                getKlines("BTCUSDT", "1h", 100)
            ]);

            setText("btcPrice", `$${formatPrice(ticker.lastPrice)}`);
            setText("btcChange", formatPercent(ticker.priceChangePercent));

            setText(
                "marketVolume",
                `$${formatCompact(ticker.quoteVolume)}`
            );

            renderDashboardChart(klines);
            renderDashboardWatchlist();
            renderRecentTrades();

        } catch (error) {
            console.error("Dashboard error:", error);
        }
    }

    function renderDashboardChart(klines) {
        const container = $("dashboardChart");

        if (!container || !window.LightweightCharts) return;

        if (!state.dashboardChart) {
            state.dashboardChart = LightweightCharts.createChart(
                container,
                chartOptions(container)
            );

            state.dashboardSeries =
                state.dashboardChart.addAreaSeries({
                    lineColor: "#20c997",
                    topColor: "rgba(32,201,151,0.25)",
                    bottomColor: "rgba(32,201,151,0.02)",
                    lineWidth: 2
                });
        }

        state.dashboardSeries.setData(
            klines.map(item => ({
                time: Math.floor(item[0] / 1000),
                value: Number(item[4])
            }))
        );

        state.dashboardChart.timeScale().fitContent();
    }

    function renderDashboardWatchlist() {
        const container = $("dashboardWatchlist");
        if (!container) return;

        container.innerHTML = state.watchlist.map(symbol => `
            <div class="watchlist-item">
                <span>${escapeHTML(symbol.replace("USDT", ""))}</span>
                <span class="muted">USDT</span>
            </div>
        `).join("");
    }

    async function renderRecentTrades() {
        const container = $("recentTrades");
        if (!container) return;

        try {
            const trades = await api("/trades", {
                symbol: "BTCUSDT",
                limit: 5
            });

            container.innerHTML = trades.map(trade => `
                <div class="trade-row">
                    <span>${formatPrice(trade.price)}</span>
                    <span class="${trade.isBuyerMaker ? "negative" : "positive"}">
                        ${trade.isBuyerMaker ? "Продажа" : "Покупка"}
                    </span>
                    <span>${formatPrice(trade.qty)}</span>
                </div>
            `).join("");

        } catch (error) {
            console.error("Recent trades error:", error);
        }
    }

    // --------------------------------------------------
    // CHARTS
    // --------------------------------------------------

    function chartOptions(container) {
        return {
            width: container.clientWidth || 600,
            height: container.clientHeight || 350,
            layout: {
                background: { color: "transparent" },
                textColor: "#9aa8bb"
            },
            grid: {
                vertLines: { color: "rgba(120,140,160,0.08)" },
                horzLines: { color: "rgba(120,140,160,0.08)" }
            },
            rightPriceScale: {
                borderColor: "rgba(120,140,160,0.2)"
            },
            timeScale: {
                borderColor: "rgba(120,140,160,0.2)",
                timeVisible: true
            },
            crosshair: {
                mode: 1
            }
        };
    }

    function bindCharts() {
        document.querySelectorAll("[data-interval]").forEach(button => {
            button.addEventListener("click", () => {
                state.interval = button.dataset.interval;

                document.querySelectorAll("[data-interval]").forEach(item => {
                    item.classList.toggle(
                        "active",
                        item.dataset.interval === state.interval
                    );
                });

                loadMainChart();
            });
        });

        const symbolSelect = $("chartSymbol");

        if (symbolSelect) {
            symbolSelect.addEventListener("change", () => {
                state.symbol = symbolSelect.value;
                loadMainChart();
            });
        }

        ["smaToggle", "emaToggle", "bollingerToggle"].forEach(id => {
            const element = $(id);

            if (element) {
                element.addEventListener("change", () => {
                    loadMainChart();
                });
            }
        });
    }

    async function loadMainChart() {
        const container = $("mainChart");

        if (!container || !window.LightweightCharts || state.chartLoading) {
            return;
        }

        state.chartLoading = true;

        try {
            const klines = await getKlines(
                state.symbol,
                state.interval,
                200
            );

            const candles = klines.map(item => ({
                time: Math.floor(item[0] / 1000),
                open: Number(item[1]),
                high: Number(item[2]),
                low: Number(item[3]),
                close: Number(item[4])
            }));

            if (!state.mainChart) {
                state.mainChart = LightweightCharts.createChart(
                    container,
                    chartOptions(container)
                );

                state.candleSeries =
                    state.mainChart.addCandlestickSeries({
                        upColor: "#20c997",
                        downColor: "#ff5c70",
                        borderUpColor: "#20c997",
                        borderDownColor: "#ff5c70",
                        wickUpColor: "#20c997",
                        wickDownColor: "#ff5c70"
                    });

                state.smaSeries = state.mainChart.addLineSeries({
                    color: "#f0b90b",
                    lineWidth: 1,
                    title: "SMA"
                });

                state.emaSeries = state.mainChart.addLineSeries({
                    color: "#4dabf7",
                    lineWidth: 1,
                    title: "EMA"
                });

                state.bollingerUpper = state.mainChart.addLineSeries({
                    color: "rgba(180,140,255,0.7)",
                    lineWidth: 1
                });

                state.bollingerLower = state.mainChart.addLineSeries({
                    color: "rgba(180,140,255,0.7)",
                    lineWidth: 1
                });
            }

            state.candleSeries.setData(candles);

            const closes = candles.map(item => item.close);
            const times = candles.map(item => item.time);

            const sma = calculateSMA(closes, 20);
            const ema = calculateEMA(closes, 20);
            const bands = calculateBollinger(closes, 20, 2);

            state.smaSeries.setData(
                makeLineData(times, sma)
            );

            state.emaSeries.setData(
                makeLineData(times, ema)
            );

            state.bollingerUpper.setData(
                makeLineData(times, bands.upper)
            );

            state.bollingerLower.setData(
                makeLineData(times, bands.lower)
            );

            state.smaSeries.applyOptions({
                visible: $("smaToggle")?.checked ?? false
            });

            state.emaSeries.applyOptions({
                visible: $("emaToggle")?.checked ?? false
            });

            const bollingerVisible =
                $("bollingerToggle")?.checked ?? false;

            state.bollingerUpper.applyOptions({
                visible: bollingerVisible
            });

            state.bollingerLower.applyOptions({
                visible: bollingerVisible
            });

            const last = candles[candles.length - 1];
            const first = candles[0];

            setText("chartCurrentPrice", `$${formatPrice(last.close)}`);

            const change = ((last.close - first.open) / first.open) * 100;
            setText("chartPriceChange", formatPercent(change));

            state.mainChart.timeScale().fitContent();

            renderIndicatorCharts(times, closes);

        } catch (error) {
            console.error("Main chart error:", error);
        } finally {
            state.chartLoading = false;
        }
    }

    function makeLineData(times, values) {
        return values
            .map((value, index) => ({
                time: times[index],
                value
            }))
            .filter(item => Number.isFinite(item.value));
    }

    // --------------------------------------------------
    // INDICATORS
    // --------------------------------------------------

    function calculateSMA(values, period) {
        return values.map((value, index) => {
            if (index < period - 1) return null;

            const slice = values.slice(index - period + 1, index + 1);
            return slice.reduce((sum, item) => sum + item, 0) / period;
        });
    }

    function calculateEMA(values, period) {
        const result = [];
        const multiplier = 2 / (period + 1);
        let previous = null;

        values.forEach((value, index) => {
            if (index < period - 1) {
                result.push(null);
                return;
            }

            if (previous === null) {
                const initial = values
                    .slice(0, period)
                    .reduce((sum, item) => sum + item, 0) / period;

                previous = initial;
            } else {
                previous = (value - previous) * multiplier + previous;
            }

            result.push(previous);
        });

        return result;
    }

    function calculateBollinger(values, period = 20, multiplier = 2) {
        const upper = [];
        const lower = [];

        values.forEach((value, index) => {
            if (index < period - 1) {
                upper.push(null);
                lower.push(null);
                return;
            }

            const slice = values.slice(index - period + 1, index + 1);
            const average = slice.reduce((sum, item) => sum + item, 0) / period;

            const variance = slice.reduce(
                (sum, item) => sum + Math.pow(item - average, 2),
                0
            ) / period;

            const deviation = Math.sqrt(variance);

            upper.push(average + multiplier * deviation);
            lower.push(average - multiplier * deviation);
        });

        return { upper, lower };
    }

    function calculateRSI(values, period = 14) {
        const result = new Array(values.length).fill(null);

        if (values.length <= period) return result;

        let gains = 0;
        let losses = 0;

        for (let i = 1; i <= period; i++) {
            const difference = values[i] - values[i - 1];

            if (difference >= 0) gains += difference;
            else losses += Math.abs(difference);
        }

        let averageGain = gains / period;
        let averageLoss = losses / period;

        result[period] = averageLoss === 0
            ? 100
            : 100 - 100 / (1 + averageGain / averageLoss);

        for (let i = period + 1; i < values.length; i++) {
            const difference = values[i] - values[i - 1];
            const gain = Math.max(difference, 0);
            const loss = Math.max(-difference, 0);

            averageGain = (averageGain * (period - 1) + gain) / period;
            averageLoss = (averageLoss * (period - 1) + loss) / period;

            result[i] = averageLoss === 0
                ? 100
                : 100 - 100 / (1 + averageGain / averageLoss);
        }

        return result;
    }

    function calculateMACD(values) {
        const fast = calculateEMA(values, 12);
        const slow = calculateEMA(values, 26);

        const macd = values.map((value, index) => {
            if (fast[index] === null || slow[index] === null) return null;
            return fast[index] - slow[index];
        });

        const validMacd = macd.map(value => value ?? 0);
        const signal = calculateEMA(validMacd, 9);

        const histogram = macd.map((value, index) => {
            if (value === null || signal[index] === null) return null;
            return value - signal[index];
        });

        return { macd, signal, histogram };
    }

    function renderIndicatorCharts(times, closes) {
        const rsiContainer = $("rsiChart");
        const macdContainer = $("macdChart");

        if (!window.LightweightCharts) return;

        const rsiValues = calculateRSI(closes);
        const macdValues = calculateMACD(closes);

        if (rsiContainer) {
            if (!state.rsiChart) {
                state.rsiChart = LightweightCharts.createChart(
                    rsiContainer,
                    chartOptions(rsiContainer)
                );

                state.rsiSeries = state.rsiChart.addLineSeries({
                    color: "#b197fc",
                    lineWidth: 2
                });
            }

            state.rsiSeries.setData(makeLineData(times, rsiValues));
            state.rsiChart.timeScale().fitContent();
        }

        if (macdContainer) {
            if (!state.macdChart) {
                state.macdChart = LightweightCharts.createChart(
                    macdContainer,
                    chartOptions(macdContainer)
                );

                state.macdSeries = state.macdChart.addLineSeries({
                    color: "#4dabf7",
                    lineWidth: 2
                });

                state.macdSignalSeries = state.macdChart.addLineSeries({
                    color: "#f0b90b",
                    lineWidth: 2
                });
            }

            state.macdSeries.setData(
                makeLineData(times, macdValues.macd)
            );

            state.macdSignalSeries.setData(
                makeLineData(times, macdValues.signal)
            );

            state.macdChart.timeScale().fitContent();
        }
    }

    // --------------------------------------------------
    // WATCHLIST
    // --------------------------------------------------

    function bindWatchlist() {
        const button = $("addWatchlistButton");
        const select = $("watchlistSymbol");

        if (button) {
            button.addEventListener("click", async () => {
                const symbol = select?.value;

                if (!symbol) return;

                if (state.watchlist.includes(symbol)) {
                    showWatchlistMessage("Монета уже есть в избранном");
                    return;
                }

                state.watchlist.push(symbol);

                renderWatchlist();
                renderDashboardWatchlist();

                await saveSettings();
            });
        }
    }

    function showWatchlistMessage(message) {
        setSaveStatus(message);
        setTimeout(() => setSaveStatus(""), 2500);
    }

    function renderWatchlist() {
        const container = $("watchlistContainer");
        if (!container) return;

        if (!state.watchlist.length) {
            container.innerHTML = "<p>Список пока пуст.</p>";
            return;
        }

        container.innerHTML = state.watchlist.map(symbol => `
            <div class="watchlist-item">
                <span>${escapeHTML(symbol)}</span>
                <button
                    type="button"
                    class="remove-watchlist"
                    data-remove-symbol="${escapeHTML(symbol)}"
                    aria-label="Удалить ${escapeHTML(symbol)}"
                >×</button>
            </div>
        `).join("");

        container.querySelectorAll("[data-remove-symbol]").forEach(button => {
            button.addEventListener("click", async () => {
                const symbol = button.dataset.removeSymbol;

                state.watchlist = state.watchlist.filter(
                    item => item !== symbol
                );

                renderWatchlist();
                renderDashboardWatchlist();

                await saveSettings();
            });
        });
    }

    // --------------------------------------------------
    // SETTINGS / SUPABASE
    // --------------------------------------------------

    async function loadSettings() {
        if (!db || !state.user) return;

        try {
            const { data, error } = await db
                .from("user_data")
                .select("settings")
                .eq("user_id", state.user.id)
                .maybeSingle();

            if (error) throw error;

            if (data?.settings) {
                if (Array.isArray(data.settings.watchlist)) {
                    state.watchlist = data.settings.watchlist;
                }

                if (data.settings.theme) {
                    state.theme = data.settings.theme;
                    applyTheme(state.theme);
                }
            }

            const themeSelect = $("themeSelect");
            if (themeSelect) themeSelect.value = state.theme;

        } catch (error) {
            console.error("Settings load error:", error);
            setSaveStatus("Не удалось загрузить настройки");
        }
    }

    async function saveSettings() {
        if (!db || !state.user) return;

        setSaveStatus("Сохранение...");

        try {
            const settings = {
                watchlist: state.watchlist,
                theme: state.theme
            };

            const { error } = await db
                .from("user_data")
                .upsert({
                    user_id: state.user.id,
                    settings,
                    updated_at: new Date().toISOString()
                }, {
                    onConflict: "user_id"
                });

            if (error) throw error;

            setSaveStatus("Сохранено");

        } catch (error) {
            console.error("Settings save error:", error);
            setSaveStatus("Ошибка сохранения");
        }
    }

    function bindSettings() {
        const themeSelect = $("themeSelect");

        if (themeSelect) {
            themeSelect.addEventListener("change", async () => {
                state.theme = themeSelect.value;
                applyTheme(state.theme);
                await saveSettings();
            });
        }
    }

    function applyTheme(theme) {
        document.body.classList.toggle("light-theme", theme === "light");
    }

    // --------------------------------------------------
    // SCANNER
    // --------------------------------------------------

    function bindScanner() {
        const button = $("scannerRefresh");

        if (button) {
            button.addEventListener("click", () => loadScanner());
        }
    }

    async function loadScanner() {
        const container = $("scannerResults");
        if (!container) return;

        container.innerHTML = "<p>Загрузка данных рынка...</p>";

        try {
            const tickers = await api("/ticker/24hr");

            const results = tickers
                .filter(item => state.watchlist.includes(item.symbol))
                .sort((a, b) =>
                    Math.abs(Number(b.priceChangePercent)) -
                    Math.abs(Number(a.priceChangePercent))
                );

            if (!results.length) {
                container.innerHTML = "<p>Добавьте монеты в избранное.</p>";
                return;
            }

            container.innerHTML = results.map(item => `
                <div class="scanner-item">
                    <strong>${escapeHTML(item.symbol)}</strong>
                    <span>$${formatPrice(item.lastPrice)}</span>
                    <span class="${Number(item.priceChangePercent) >= 0 ? "positive" : "negative"}">
                        ${formatPercent(item.priceChangePercent)}
                    </span>
                </div>
            `).join("");

        } catch (error) {
            console.error("Scanner error:", error);
            container.innerHTML = "<p>Не удалось загрузить сканер.</p>";
        }
    }

    // --------------------------------------------------
    // MARKET TABLE
    // --------------------------------------------------

    function bindMarketControls() {
        const refresh = $("refreshButton");

        if (refresh) {
            refresh.addEventListener("click", () => {
                loadPublicMarket();
                loadMarketTable();
            });
        }
    }

    async function loadMarketTable() {
        const container = $("marketTable");
        if (!container) return;

        try {
            const tickers = await api("/ticker/24hr");

            const results = tickers
                .filter(item => state.watchlist.includes(item.symbol))
                .sort((a, b) =>
                    Number(b.quoteVolume) - Number(a.quoteVolume)
                );

            container.innerHTML = `
                <div class="market-row market-header">
                    <span>Актив</span>
                    <span>Цена</span>
                    <span>Изменение</span>
                    <span>Объём</span>
                </div>
                ${results.map(item => `
                    <div class="market-row">
                        <span>${escapeHTML(item.symbol)}</span>
                        <span>$${formatPrice(item.lastPrice)}</span>
                        <span class="${Number(item.priceChangePercent) >= 0 ? "positive" : "negative"}">
                            ${formatPercent(item.priceChangePercent)}
                        </span>
                        <span>${formatCompact(item.quoteVolume)}</span>
                    </div>
                `).join("")}
            `;

        } catch (error) {
            console.error("Market table error:", error);
            container.innerHTML = "<p>Ошибка загрузки рынка.</p>";
        }
    }

    // --------------------------------------------------
    // ORDER BOOK
    // --------------------------------------------------

    async function loadOrderBook() {
        const symbol = $("orderbookSymbol")?.value || state.symbol;

        try {
            const data = await api("/depth", {
                symbol,
                limit: 10
            });

            setHTML("orderbookBids", data.bids.map(item => `
                <div class="orderbook-row positive">
                    <span>${formatPrice(item[0])}</span>
                    <span>${formatPrice(item[1])}</span>
                </div>
            `).join(""));

            setHTML("orderbookAsks", data.asks.map(item => `
                <div class="orderbook-row negative">
                    <span>${formatPrice(item[0])}</span>
                    <span>${formatPrice(item[1])}</span>
                </div>
            `).join(""));

        } catch (error) {
            console.error("Order book error:", error);
            setHTML("orderbookBids", "<p>Нет данных</p>");
            setHTML("orderbookAsks", "<p>Нет данных</p>");
        }
    }

    // --------------------------------------------------
    // CHAT
    // --------------------------------------------------

    function bindChat() {
        const form = $("chatForm");
        const input = $("chatInput");

        if (!form || !input) return;

        form.addEventListener("submit", async event => {
            event.preventDefault();

            const message = input.value.trim();

            if (!message || !state.user || !db) return;

            const button = $("sendChatButton");
            setLoading(button, true, "Отправка...");

            try {
                const username =
                    state.user.user_metadata?.full_name ||
                    state.user.email?.split("@")[0] ||
                    "Пользователь";

                const { error } = await db
                    .from("chat_messages")
                    .insert({
                        user_id: state.user.id,
                        username,
                        message
                    });

                if (error) throw error;

                input.value = "";
                await loadChat();

            } catch (error) {
                console.error("Chat send error:", error);
                setSaveStatus("Не удалось отправить сообщение");
            } finally {
                setLoading(button, false);
            }
        });
    }

    async function loadChat() {
        if (!db) return;

        try {
            const { data, error } = await db
                .from("chat_messages")
                .select("id,user_id,username,message,created_at")
                .order("created_at", { ascending: true })
                .limit(100);

            if (error) throw error;

            renderChat(data || []);

        } catch (error) {
            console.error("Chat load error:", error);
        }
    }

    function renderChat(messages) {
        const container = $("chatMessages");
        if (!container) return;

        container.innerHTML = messages.map(item => {
            const time = item.created_at
                ? new Date(item.created_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit"
                })
                : "";

            return `
                <div class="chat-message">
                    <div class="chat-message-header">
                        <strong>${escapeHTML(item.username)}</strong>
                        <small>${escapeHTML(time)}</small>
                    </div>
                    <p>${escapeHTML(item.message)}</p>
                </div>
            `;
        }).join("");

        container.scrollTop = container.scrollHeight;
    }

    function subscribeChat() {
        if (!db || state.chatSubscription) return;

        state.chatSubscription = db
            .channel("public-chat")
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
                    "chatOnlineStatus",
                    status === "SUBSCRIBED" ? "Онлайн" : "Подключение..."
                );
            });
    }

    // --------------------------------------------------
    // CLOCK
    // --------------------------------------------------

    function startClock() {
        if (state.clockTimer) clearInterval(state.clockTimer);

        const update = () => {
            const element = $("marketTime");
            if (!element) return;

            element.textContent = new Date().toLocaleString("ru-RU");
        };

        update();
        state.clockTimer = setInterval(update, 1000);
    }

    // --------------------------------------------------
    // RESIZE
    // --------------------------------------------------

    function resizeCharts() {
        const charts = [
            ["mainChart", state.mainChart],
            ["dashboardChart", state.dashboardChart],
            ["rsiChart", state.rsiChart],
            ["macdChart", state.macdChart]
        ];

        charts.forEach(([id, chart]) => {
            const container = $(id);

            if (container && chart) {
                chart.applyOptions({
                    width: container.clientWidth
                });
            }
        });
    }

    window.addEventListener("resize", resizeCharts);

    // --------------------------------------------------
    // ERROR HANDLING
    // --------------------------------------------------

    window.addEventListener("error", event => {
        console.error("Application error:", event.error || event.message);
    });

    window.addEventListener("unhandledrejection", event => {
        console.error("Unhandled promise rejection:", event.reason);
    });

    // --------------------------------------------------
    // START
    // --------------------------------------------------

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

})();
