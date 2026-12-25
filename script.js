
/* =========================================================
   RITEIL TRADING BETA 10.0
   Market Intelligence Terminal
   ========================================================= */

"use strict";

(() => {
    const CONFIG = {
        SUPABASE_URL: "https://avnbuowbqnezslwercvo.supabase.co",

        // Только публичный publishable key.
        SUPABASE_KEY: "sb_publishable_bCy1Ze8u_PjeaYabAUvRPQ_zvT1v-YP",

        BINANCE_API: "https://data-api.binance.vision/api/v3",

        DEFAULT_SYMBOL: "BTCUSDT",
        DEFAULT_INTERVAL: "1m",

        WATCHLIST: [
            "BTCUSDT",
            "ETHUSDT",
            "BNBUSDT",
            "SOLUSDT",
            "XRPUSDT",
            "ADAUSDT"
        ]
    };

    const state = {
        user: null,
        session: null,
        currentPage: "dashboard",
        symbol: CONFIG.DEFAULT_SYMBOL,
        interval: CONFIG.DEFAULT_INTERVAL,

        watchlist: ["BTCUSDT", "ETHUSDT"],
        marketData: [],
        chartData: [],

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

        realtimeChannel: null,
        chatSubscription: null,

        initialized: false,
        loading: false,
        lastPrice: null
    };

    let db = null;

    const $ = (id) => document.getElementById(id);

    const formatPrice = (value) => {
        const number = Number(value);

        if (!Number.isFinite(number)) return "--";

        return new Intl.NumberFormat("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(number);
    };

    const formatCompact = (value) => {
        const number = Number(value);

        if (!Number.isFinite(number)) return "--";

        return new Intl.NumberFormat("en-US", {
            notation: "compact",
            maximumFractionDigits: 2
        }).format(number);
    };

    const escapeHTML = (value) => {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    };

    const setText = (id, value) => {
        const element = $(id);
        if (element) element.textContent = value;
    };

    const setHTML = (id, value) => {
        const element = $(id);
        if (element) element.innerHTML = value;
    };

    const showMessage = (id, message, type = "") => {
        const element = $(id);
        if (!element) return;

        element.textContent = message;
        element.className = type;
    };

    const setStatus = (message, online = false) => {
        setText("connectionStatus", message);

        const dot = $("connectionDot");

        if (dot) {
            dot.classList.toggle("online", online);
            dot.classList.toggle("offline", !online);
        }
    };

    const setSaveStatus = (message) => {
        setText("saveStatus", message);
        setText("settingsSyncStatus", message);
    };

    /* =====================================================
       INITIALIZATION
       ===================================================== */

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

        updateClock();

        setInterval(updateClock, 1000);

        if (!window.supabase?.createClient) {
            showMessage(
                "authMessage",
                "Не удалось загрузить библиотеку Supabase."
            );
            return;
        }

        try {
            db = window.supabase.createClient(
                CONFIG.SUPABASE_URL,
                CONFIG.SUPABASE_KEY,
                {
                    auth: {
                        persistSession: true,
                        autoRefreshToken: true,
                        detectSessionInUrl: true
                    }
                }
            );

            const { data, error } = await db.auth.getSession();

            if (error) throw error;

            if (data.session) {
                await openApplication(data.session);
            } else {
                showAuthScreen();
            }

            db.auth.onAuthStateChange((event, session) => {
                if (session && !state.user) {
                    setTimeout(() => {
                        openApplication(session).catch(console.error);
                    }, 0);
                }

                if (!session && state.user) {
                    closeApplication();
                }
            });

        } catch (error) {
            console.error("Supabase initialization:", error);

            showMessage(
                "authMessage",
                "Ошибка подключения: " + error.message
            );
        }

        loadPublicMarket();
    }

    function showAuthScreen() {
        $("authScreen")?.classList.remove("hidden");
        $("appShell")?.classList.add("hidden");
    }

    /* =====================================================
       AUTHENTICATION
       ===================================================== */

    function bindAuthentication() {
        $("googleLoginButton")?.addEventListener("click", loginGoogle);

        $("logoutButton")?.addEventListener("click", logout);
    }

    async function loginGoogle() {
        if (!db) return;

        try {
            showMessage("authMessage", "Перенаправление в Google...");

            const { error } = await db.auth.signInWithOAuth({
                provider: "google",
                options: {
                    redirectTo: window.location.origin +
                        window.location.pathname
                }
            });

            if (error) throw error;

        } catch (error) {
            console.error("Google login:", error);

            showMessage(
                "authMessage",
                "Ошибка входа: " + error.message
            );
        }
    }

    async function logout() {
        if (!db) return;

        try {
            const { error } = await db.auth.signOut();

            if (error) throw error;

            closeApplication();

        } catch (error) {
            console.error("Logout:", error);
        }
    }

    async function openApplication(session) {
        if (!session?.user) return;

        state.session = session;
        state.user = session.user;

        $("authScreen")?.classList.add("hidden");
        $("appShell")?.classList.remove("hidden");

        setText("userEmail", state.user.email || "Пользователь");
        setText("profileEmail", state.user.email || "—");

        setStatus("Подключено", true);

        await loadSettings();

        await loadDashboard();

        await loadChat();

        subscribeToChat();

        startMarketRefresh();

        navigate("dashboard");
    }

    function closeApplication() {
        state.user = null;
        state.session = null;

        if (state.chatSubscription) {
            db?.removeChannel(state.chatSubscription);
            state.chatSubscription = null;
        }

        if (state.realtimeChannel) {
            db?.removeChannel(state.realtimeChannel);
            state.realtimeChannel = null;
        }

        $("appShell")?.classList.add("hidden");
        $("authScreen")?.classList.remove("hidden");

        setStatus("Не подключено", false);
    }

    /* =====================================================
       NAVIGATION
       ===================================================== */

    const PAGE_NAMES = {
        dashboard: "Обзор",
        charts: "Графики",
        scanner: "Сканер",
        watchlist: "Избранное",
        orderbook: "Стакан",
        market: "Рынок",
        chat: "Чат",
        settings: "Настройки"
    };

    function bindNavigation() {
        document.querySelectorAll("[data-page]").forEach(button => {
            button.addEventListener("click", () => {
                navigate(button.dataset.page);
            });
        });

        document.querySelectorAll("[data-open-page]").forEach(button => {
            button.addEventListener("click", () => {
                navigate(button.dataset.openPage);
            });
        });
    }

    function navigate(page) {
        if (!PAGE_NAMES[page]) return;

        state.currentPage = page;

        document.querySelectorAll(".page").forEach(section => {
            section.classList.remove("active");
        });

        $("page-" + page)?.classList.add("active");

        document.querySelectorAll("[data-page]").forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.page === page
            );
        });

        setText("pageTitle", PAGE_NAMES[page]);

        if (page === "charts") {
            setTimeout(() => {
                resizeCharts();
                loadMainChart();
            }, 50);
        }

        if (page === "scanner") loadScanner();
        if (page === "watchlist") renderWatchlist();
        if (page === "orderbook") loadOrderbook();
        if (page === "market") loadMarketTable();
        if (page === "chat") loadChat();
    }

    /* =====================================================
       BINANCE API
       ===================================================== */

    async function api(path) {
        const response = await fetch(CONFIG.BINANCE_API + path, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(
                "Binance API error: " + response.status
            );
        }

        return response.json();
    }

    async function getTicker(symbol) {
        return api("/ticker/24hr?symbol=" + encodeURIComponent(symbol));
    }

    async function getKlines(symbol, interval, limit = 300) {
        return api(
            "/klines?symbol=" +
            encodeURIComponent(symbol) +
            "&interval=" +
            encodeURIComponent(interval) +
            "&limit=" +
            limit
        );
    }

    /* =====================================================
       PUBLIC MARKET
       ===================================================== */

    async function loadPublicMarket() {
        try {
            const [btc, eth] = await Promise.all([
                getTicker("BTCUSDT"),
                getTicker("ETHUSDT")
            ]);

            renderTicker("btc", btc);
            renderTicker("eth", eth);

            setStatus("Рынок доступен", true);

        } catch (error) {
            console.error("Public market:", error);
            setStatus("Ошибка рынка", false);
        }
    }

    function renderTicker(prefix, ticker) {
        setText(
            prefix + "Price",
            "$" + formatPrice(ticker.lastPrice)
        );

        const change = Number(ticker.priceChangePercent);
        const element = $(prefix + "Change");

        if (element) {
            element.textContent =
                (change >= 0 ? "+" : "") +
                change.toFixed(2) + "%";

            element.className =
                "stat-change " +
                (change >= 0 ? "positive-text" : "negative-text");
        }
    }

    function startMarketRefresh() {
        loadPublicMarket();

        if (state.marketTimer) {
            clearInterval(state.marketTimer);
        }

        state.marketTimer = setInterval(() => {
            loadPublicMarket();

            if (state.currentPage === "dashboard") {
                loadDashboard();
            }
        }, 30000);
    }

    /* =====================================================
       DASHBOARD
       ===================================================== */

    async function loadDashboard() {
        try {
            const [ticker, chartData, trades] = await Promise.all([
                getTicker("BTCUSDT"),
                getKlines("BTCUSDT", "1h", 100),
                api("/trades?symbol=BTCUSDT&limit=10")
            ]);

            setText(
                "marketVolume",
                "$" + formatCompact(ticker.quoteVolume)
            );

            setText("marketStatus", "LIVE");

            renderDashboardChart(chartData);
            renderTrades(trades);

        } catch (error) {
            console.error("Dashboard:", error);
        }

        renderDashboardWatchlist();
    }

    function renderTrades(trades) {
        const rows = trades.map(trade => {
            const buy = !trade.isBuyerMaker;

            return `
                <tr>
                    <td>$${formatPrice(trade.price)}</td>
                    <td>${Number(trade.qty).toFixed(5)}</td>
                    <td class="${buy ? "positive-text" : "negative-text"}">
                        ${buy ? "BUY" : "SELL"}
                    </td>
                    <td>${new Date(trade.time).toLocaleTimeString()}</td>
                </tr>
            `;
        }).join("");

        setHTML("recentTrades", rows || `
            <tr><td colspan="4">Нет данных</td></tr>
        `);
    }

    /* =====================================================
       CHARTS
       ===================================================== */

    function bindCharts() {
        $("chartSymbol")?.addEventListener("change", event => {
            state.symbol = event.target.value;
            loadMainChart();
        });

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

        ["smaToggle", "emaToggle", "bollingerToggle"].forEach(id => {
            $(id)?.addEventListener("change", updateIndicators);
        });

        $("refreshButton")?.addEventListener("click", () => {
            loadPublicMarket();
            loadDashboard();

            if (state.currentPage === "charts") {
                loadMainChart();
            }
        });
    }

    function createChart(container, height = 400) {
        if (!container || !window.LightweightCharts) return null;

        return LightweightCharts.createChart(container, {
            width: Math.max(container.clientWidth, 300),
            height,

            layout: {
                background: { color: "#0e1725" },
                textColor: "#9aabc0"
            },

            grid: {
                vertLines: { color: "#19283b" },
                horzLines: { color: "#19283b" }
            },

            rightPriceScale: {
                borderColor: "#243449"
            },

            timeScale: {
                borderColor: "#243449",
                timeVisible: true,
                secondsVisible: false
            },

            crosshair: {
                mode: LightweightCharts.CrosshairMode.Normal
            }
        });
    }

    function initializeCharts() {
        if (!window.LightweightCharts) return;

        const main = $("mainChart");
        const dashboard = $("dashboardChart");

        if (main && !state.mainChart) {
            state.mainChart = createChart(main, 440);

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
                color: "#f5c451",
                lineWidth: 2,
                visible: false
            });

            state.emaSeries = state.mainChart.addLineSeries({
                color: "#58a6ff",
                lineWidth: 2,
                visible: false
            });

            state.bollingerUpper = state.mainChart.addLineSeries({
                color: "#9b8cff",
                lineWidth: 1,
                visible: false
            });

            state.bollingerLower = state.mainChart.addLineSeries({
                color: "#9b8cff",
                lineWidth: 1,
                visible: false
            });
        }

        if (dashboard && !state.dashboardChart) {
            state.dashboardChart = createChart(dashboard, 300);

            state.dashboardSeries =
                state.dashboardChart.addAreaSeries({
                    lineColor: "#20c997",
                    topColor: "rgba(32,201,151,0.25)",
                    bottomColor: "rgba(32,201,151,0.01)",
                    lineWidth: 2
                });
        }
    }

    async function loadMainChart() {
        initializeCharts();

        if (!state.candleSeries) return;

        try {
            const raw = await getKlines(
                state.symbol,
                state.interval,
                300
            );

            state.chartData = raw.map(item => ({
                time: Math.floor(item[0] / 1000),
                open: Number(item[1]),
                high: Number(item[2]),
                low: Number(item[3]),
                close: Number(item[4]),
                volume: Number(item[5])
            }));

            state.candleSeries.setData(state.chartData);

            state.lastPrice =
                state.chartData[state.chartData.length - 1]?.close;

            setText(
                "chartCurrentPrice",
                "$" + formatPrice(state.lastPrice)
            );

            state.mainChart.timeScale().fitContent();

            updateIndicators();

        } catch (error) {
            console.error("Main chart:", error);
        }
    }

    function renderDashboardChart(raw) {
        initializeCharts();

        if (!state.dashboardSeries) return;

        const data = raw.map(item => ({
            time: Math.floor(item[0] / 1000),
            value: Number(item[4])
        }));

        state.dashboardSeries.setData(data);
        state.dashboardChart.timeScale().fitContent();
    }

    function calculateSMA(data, period = 20) {
        const result = [];

        for (let i = period - 1; i < data.length; i++) {
            const average = data
                .slice(i - period + 1, i + 1)
                .reduce((sum, item) => sum + item.close, 0) / period;

            result.push({
                time: data[i].time,
                value: average
            });
        }

        return result;
    }

    function calculateEMA(data, period = 20) {
        if (data.length < period) return [];

        const multiplier = 2 / (period + 1);

        let previous = data
            .slice(0, period)
            .reduce((sum, item) => sum + item.close, 0) / period;

        const result = [{
            time: data[period - 1].time,
            value: previous
        }];

        for (let i = period; i < data.length; i++) {
            previous =
                (data[i].close - previous) * multiplier + previous;

            result.push({
                time: data[i].time,
                value: previous
            });
        }

        return result;
    }

    function calculateBollinger(data, period = 20, deviation = 2) {
        const upper = [];
        const lower = [];

        for (let i = period - 1; i < data.length; i++) {
            const values = data
                .slice(i - period + 1, i + 1)
                .map(item => item.close);

            const mean =
                values.reduce((sum, value) => sum + value, 0) / period;

            const variance =
                values.reduce(
                    (sum, value) => sum + Math.pow(value - mean, 2),
                    0
                ) / period;

            const sd = Math.sqrt(variance);

            upper.push({
                time: data[i].time,
                value: mean + deviation * sd
            });

            lower.push({
                time: data[i].time,
                value: mean - deviation * sd
            });
        }

        return { upper, lower };
    }

    function updateIndicators() {
        if (!state.chartData.length) return;

        const sma = $("smaToggle")?.checked || false;
        const ema = $("emaToggle")?.checked || false;
        const bollinger = $("bollingerToggle")?.checked || false;

        state.smaSeries?.applyOptions({ visible: sma });
        state.emaSeries?.applyOptions({ visible: ema });

        state.bollingerUpper?.applyOptions({
            visible: bollinger
        });

        state.bollingerLower?.applyOptions({
            visible: bollinger
        });

        if (sma) {
            state.smaSeries.setData(
                calculateSMA(state.chartData, 20)
            );
        }

        if (ema) {
            state.emaSeries.setData(
                calculateEMA(state.chartData, 20)
            );
        }

        if (bollinger) {
            const bands = calculateBollinger(state.chartData);

            state.bollingerUpper.setData(bands.upper);
            state.bollingerLower.setData(bands.lower);
        }
    }

    function resizeCharts() {
        [
            ["mainChart", state.mainChart],
            ["dashboardChart", state.dashboardChart]
        ].forEach(([id, chart]) => {
            const container = $(id);

            if (chart && container) {
                chart.applyOptions({
                    width: Math.max(container.clientWidth, 300)
                });
            }
        });
    }

    /* =====================================================
       WATCHLIST
       ===================================================== */

    function bindWatchlist() {
        $("addWatchlistButton")?.addEventListener("click", addWatchlist);
    }

    function addWatchlist() {
        const symbol = $("watchlistSymbol")?.value;

        if (!symbol || state.watchlist.includes(symbol)) return;

        state.watchlist.push(symbol);

        saveSettings();
        renderWatchlist();
        renderDashboardWatchlist();
    }

    function removeWatchlist(symbol) {
        state.watchlist = state.watchlist.filter(
            item => item !== symbol
        );

        saveSettings();
        renderWatchlist();
        renderDashboardWatchlist();
    }

    async function renderWatchlist() {
        const container = $("watchlistContainer");
        if (!container) return;

        if (!state.watchlist.length) {
            container.innerHTML =
                '<div class="empty-state">Список пока пуст.</div>';
            return;
        }

        container.innerHTML =
            '<div class="empty-state">Загрузка...</div>';

        const results = await Promise.all(
            state.watchlist.map(async symbol => {
                try {
                    return await getTicker(symbol);
                } catch {
                    return null;
                }
            })
        );

        container.innerHTML = results
            .filter(Boolean)
            .map(item => `
                <div class="watchlist-item">
                    <div>
                        <strong>${escapeHTML(item.symbol)}</strong>
                        <span class="muted">USDT</span>
                    </div>

                    <strong>$${formatPrice(item.lastPrice)}</strong>

                    <span class="${Number(item.priceChangePercent) >= 0
                        ? "positive-text"
                        : "negative-text"}">
                        ${Number(item.priceChangePercent).toFixed(2)}%
                    </span>

                    <button
                        class="remove-button"
                        data-remove-symbol="${escapeHTML(item.symbol)}"
                        type="button"
                    >×</button>
                </div>
            `).join("");

        container.querySelectorAll("[data-remove-symbol]").forEach(button => {
            button.addEventListener("click", () => {
                removeWatchlist(button.dataset.removeSymbol);
            });
        });
    }

    async function renderDashboardWatchlist() {
        const container = $("dashboardWatchlist");
        if (!container) return;

        const results = await Promise.all(
            state.watchlist.slice(0, 5).map(async symbol => {
                try {
                    return await getTicker(symbol);
                } catch {
                    return null;
                }
            })
        );

        container.innerHTML = results
            .filter(Boolean)
            .map(item => `
                <div class="watchlist-item">
                    <strong>${escapeHTML(item.symbol)}</strong>
                    <span>$${formatPrice(item.lastPrice)}</span>
                    <span class="${Number(item.priceChangePercent) >= 0
                        ? "positive-text"
                        : "negative-text"}">
                        ${Number(item.priceChangePercent).toFixed(2)}%
                    </span>
                </div>
            `).join("") || '<div class="empty-state">Нет активов</div>';
    }

    /* =====================================================
       SCANNER
       ===================================================== */

    function bindScanner() {
        $("scannerRefresh")?.addEventListener("click", loadScanner);
    }

    async function loadScanner() {
        const container = $("scannerResults");
        if (!container) return;

        container.innerHTML =
            '<tr><td colspan="5">Загрузка рынка...</td></tr>';

        try {
            const tickers = await api("/ticker/24hr");

            const symbols = CONFIG.WATCHLIST;

            const filtered = tickers
                .filter(item => symbols.includes(item.symbol))
                .sort((a, b) =>
                    Math.abs(Number(b.priceChangePercent)) -
                    Math.abs(Number(a.priceChangePercent))
                );

            container.innerHTML = filtered.map(item => `
                <tr>
                    <td><strong>${escapeHTML(item.symbol)}</strong></td>
                    <td>$${formatPrice(item.lastPrice)}</td>
                    <td class="${Number(item.priceChangePercent) >= 0
                        ? "positive-text"
                        : "negative-text"}">
                        ${Number(item.priceChangePercent).toFixed(2)}%
                    </td>
                    <td>$${formatCompact(item.quoteVolume)}</td>
                    <td>
                        <button
                            class="small-button"
                            data-add-symbol="${escapeHTML(item.symbol)}"
                            type="button"
                        >В избранное</button>
                    </td>
                </tr>
            `).join("");

            container.querySelectorAll("[data-add-symbol]").forEach(button => {
                button.addEventListener("click", () => {
                    const symbol = button.dataset.addSymbol;

                    if (!state.watchlist.includes(symbol)) {
                        state.watchlist.push(symbol);
                        saveSettings();
                    }
                });
            });

        } catch (error) {
            console.error("Scanner:", error);

            container.innerHTML =
                '<tr><td colspan="5">Не удалось загрузить рынок.</td></tr>';
        }
    }

    /* =====================================================
       ORDER BOOK
       ===================================================== */

    function bindMarketControls() {
        $("orderbookSymbol")?.addEventListener("change", loadOrderbook);

        $("chartSymbol")?.addEventListener("change", () => {
            setText("chartPriceChange", "--");
        });
    }

    async function loadOrderbook() {
        const symbol = $("orderbookSymbol")?.value || "BTCUSDT";

        try {
            const data = await api(
                "/depth?symbol=" + encodeURIComponent(symbol) + "&limit=15"
            );

            renderOrderbookSide("orderbookBids", data.bids);
            renderOrderbookSide("orderbookAsks", data.asks);

        } catch (error) {
            console.error("Order book:", error);
        }
    }

    function renderOrderbookSide(id, rows) {
        setHTML(id, rows.map(row => `
            <tr>
                <td>$${formatPrice(row[0])}</td>
                <td>${Number(row[1]).toFixed(5)}</td>
                <td>$${formatPrice(Number(row[0]) * Number(row[1]))}</td>
            </tr>
        `).join(""));
    }

    /* =====================================================
       MARKET TABLE
       ===================================================== */

    async function loadMarketTable() {
        const container = $("marketTable");
        if (!container) return;

        container.innerHTML =
            '<tr><td colspan="6">Загрузка...</td></tr>';

        try {
            const tickers = await api("/ticker/24hr");

            const filtered = tickers.filter(item =>
                CONFIG.WATCHLIST.includes(item.symbol)
            );

            container.innerHTML = filtered.map(item => `
                <tr>
                    <td><strong>${escapeHTML(item.symbol)}</strong></td>
                    <td>$${formatPrice(item.lastPrice)}</td>
                    <td class="${Number(item.priceChangePercent) >= 0
                        ? "positive-text"
                        : "negative-text"}">
                        ${Number(item.priceChangePercent).toFixed(2)}%
                    </td>
                    <td>$${formatPrice(item.highPrice)}</td>
                    <td>$${formatPrice(item.lowPrice)}</td>
                    <td>$${formatCompact(item.quoteVolume)}</td>
                </tr>
            `).join("");

        } catch (error) {
            console.error("Market table:", error);

            container.innerHTML =
                '<tr><td colspan="6">Ошибка загрузки данных.</td></tr>';
        }
    }

    /* =====================================================
       SUPABASE SETTINGS
       ===================================================== */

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
                const settings = data.settings;

                if (Array.isArray(settings.watchlist)) {
                    state.watchlist = settings.watchlist;
                }

                if (settings.theme === "light" ||
                    settings.theme === "dark") {
                    applyTheme(settings.theme);

                    if ($("themeSelect")) {
                        $("themeSelect").value = settings.theme;
                    }
                }
            }

            setSaveStatus("Синхронизировано");

        } catch (error) {
            console.error("Settings load:", error);
            setSaveStatus("Локальный режим");
        }
    }

    async function saveSettings() {
        if (!db || !state.user) return;

        setSaveStatus("Сохранение...");

        try {
            const settings = {
                watchlist: state.watchlist,
                theme: document.body.classList.contains("light-theme")
                    ? "light"
                    : "dark"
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
            console.error("Settings save:", error);
            setSaveStatus("Ошибка сохранения");
        }
    }

    /* =====================================================
       SETTINGS
       ===================================================== */

    function bindSettings() {
        $("themeSelect")?.addEventListener("change", event => {
            applyTheme(event.target.value);
            saveSettings();
        });
    }

    function applyTheme(theme) {
        document.body.classList.toggle(
            "light-theme",
            theme === "light"
        );
    }

    /* =====================================================
       CHAT
       ===================================================== */

    function bindChat() {
        $("chatForm")?.addEventListener("submit", async event => {
            event.preventDefault();
            await sendChatMessage();
        });
    }

    async function loadChat() {
        if (!db || !state.user) return;

        try {
            const { data, error } = await db
                .from("chat_messages")
                .select("id,user_id,username,message,created_at")
                .order("created_at", { ascending: true })
                .limit(100);

            if (error) throw error;

            renderChat(data || []);

        } catch (error) {
            console.error("Chat load:", error);

            setHTML(
                "chatMessages",
                '<div class="empty-state">Не удалось загрузить сообщения.</div>'
            );
        }
    }

    function renderChat(messages) {
        const container = $("chatMessages");
        if (!container) return;

        if (!messages.length) {
            container.innerHTML =
                '<div class="empty-state">Сообщений пока нет.</div>';
            return;
        }

        container.innerHTML = messages.map(message => `
            <div class="chat-message">
                <div class="chat-message-header">
                    <strong>${escapeHTML(message.username || "Пользователь")}</strong>
                    <span>${new Date(message.created_at).toLocaleString()}</span>
                </div>
                <p>${escapeHTML(message.message)}</p>
            </div>
        `).join("");

        container.scrollTop = container.scrollHeight;
    }

    async function sendChatMessage() {
        const input = $("chatInput");
        const message = input?.value.trim();

        if (!message || !state.user) return;

        const button = $("sendChatButton");

        if (button) button.disabled = true;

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
            console.error("Chat send:", error);
            alert("Не удалось отправить сообщение: " + error.message);

        } finally {
            if (button) button.disabled = false;
        }
    }

    function subscribeToChat() {
        if (!db || state.chatSubscription) return;

        state.chatSubscription = db
            .channel("riteil-chat")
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
                    "chatOnlineStatus",
                    status === "SUBSCRIBED"
                        ? "Подключено"
                        : "Подключение..."
                );
            });
    }

    /* =====================================================
       CLOCK
       ===================================================== */

    function updateClock() {
        setText(
            "marketTime",
            new Date().toLocaleTimeString("ru-RU", {
                hour12: false
            })
        );
    }

    /* =====================================================
       GLOBAL ERROR HANDLING
       ===================================================== */

    window.addEventListener("error", event => {
        console.error(
            "RITEIL application error:",
            event.message,
            event.filename,
            event.lineno
        );
    });

    window.addEventListener("unhandledrejection", event => {
        console.error(
            "RITEIL async error:",
            event.reason
        );
    });

    window.addEventListener("resize", resizeCharts);

    /* =====================================================
       START APPLICATION
       ===================================================== */

    document.addEventListener("DOMContentLoaded", init);

})();
