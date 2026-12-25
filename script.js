
/* =========================================================
   RITEIL TRADING V9.2
   MARKET INTELLIGENCE TERMINAL
   SUPABASE + BINANCE + LIGHTWEIGHT CHARTS
   ========================================================= */

(() => {
    "use strict";

    // Prevent duplicate initialization if script.js is loaded twice.
    if (window.__RITEIL_V92_INITIALIZED__) {
        console.warn("RITEIL: script already initialized.");
        return;
    }

    window.__RITEIL_V92_INITIALIZED__ = true;

    /* =====================================================
       CONFIGURATION
       ===================================================== */

    const CONFIG = {
        SUPABASE_URL: "https://avnbuowbqnezslwercvo.supabase.co",

        // Use your Supabase publishable key here.
        SUPABASE_KEY: "sb_publishable_bCy1Ze8u_PjeaYabAUvRPQ_zvT1v-YP",

        BINANCE_API: "https://data-api.binance.vision/api/v3",

        DEFAULT_SYMBOL: "BTCUSDT",
        DEFAULT_INTERVAL: "1h",
        DEFAULT_LIMIT: 200,

        CHAT_LIMIT: 100,
        MAX_MESSAGE_LENGTH: 1000,

        REFRESH_INTERVAL: 30000
    };

    /* =====================================================
       SUPABASE CLIENT
       ===================================================== */

    let supabaseClient = null;

    if (window.supabase && typeof window.supabase.createClient === "function") {
        try {
            supabaseClient = window.supabase.createClient(
                CONFIG.SUPABASE_URL,
                CONFIG.SUPABASE_KEY
            );
        } catch (error) {
            console.error("Supabase initialization failed:", error);
        }
    } else {
        console.error("Supabase library is missing from index.html.");
    }

    /* =====================================================
       APPLICATION STATE
       ===================================================== */

    const state = {
        user: null,
        profile: null,

        symbol: CONFIG.DEFAULT_SYMBOL,
        interval: CONFIG.DEFAULT_INTERVAL,

        candles: [],
        ticker: null,

        chart: null,
        candleSeries: null,
        volumeSeries: null,

        realtimeChannel: null,

        watchlist: [
            "BTCUSDT",
            "ETHUSDT",
            "BNBUSDT",
            "SOLUSDT",
            "XRPUSDT"
        ],

        settings: {},
        drawings: [],

        currentPage: "dashboard",
        marketTimer: null,
        chatLoading: false
    };

    /* =====================================================
       DOM HELPERS
       ===================================================== */

    const $ = (selector) => document.querySelector(selector);

    const byId = (id) => document.getElementById(id);

    function setText(id, value) {
        const element = byId(id);
        if (element) element.textContent = value ?? "";
    }

    function setHTML(id, value) {
        const element = byId(id);
        if (element) element.innerHTML = value ?? "";
    }

    function show(element) {
        if (element) element.classList.remove("hidden");
    }

    function hide(element) {
        if (element) element.classList.add("hidden");
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, (character) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[character]);
    }

    function formatPrice(value) {
        const number = Number(value);

        if (!Number.isFinite(number)) return "--";

        return new Intl.NumberFormat("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: number >= 1000 ? 2 : 6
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

    function formatTime(timestamp) {
        if (!timestamp) return "--";

        return new Date(timestamp).toLocaleString();
    }

    function notify(message, type = "info") {
        console.log(`[RITEIL ${type.toUpperCase()}]`, message);

        const notice =
            byId("authMessage") ||
            byId("chatNotice") ||
            byId("notification");

        if (!notice) return;

        notice.textContent = message;
        notice.dataset.type = type;

        notice.classList.remove("hidden");

        window.setTimeout(() => {
            notice.classList.add("hidden");
        }, 4000);
    }

    function setButtonLoading(button, loading, loadingText = "Loading...") {
        if (!button) return;

        if (loading) {
            button.dataset.originalText = button.textContent;
            button.textContent = loadingText;
            button.disabled = true;
        } else {
            button.textContent =
                button.dataset.originalText || button.textContent;

            button.disabled = false;
        }
    }

    /* =====================================================
       API HELPERS
       ===================================================== */

    async function apiGet(endpoint) {
        const response = await fetch(endpoint, {
            method: "GET",
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error(`API error: ${response.status}`);
        }

        return response.json();
    }

    async function getKlines(symbol, interval, limit = CONFIG.DEFAULT_LIMIT) {
        const url = new URL(`${CONFIG.BINANCE_API}/klines`);

        url.searchParams.set("symbol", symbol);
        url.searchParams.set("interval", interval);
        url.searchParams.set("limit", String(limit));

        const data = await apiGet(url);

        return data.map((candle) => ({
            time: Math.floor(Number(candle[0]) / 1000),
            open: Number(candle[1]),
            high: Number(candle[2]),
            low: Number(candle[3]),
            close: Number(candle[4]),
            volume: Number(candle[5])
        }));
    }

    async function getTicker(symbol) {
        const url = new URL(`${CONFIG.BINANCE_API}/ticker/24hr`);

        url.searchParams.set("symbol", symbol);

        return apiGet(url);
    }

    async function getOrderBook(symbol) {
        const url = new URL(`${CONFIG.BINANCE_API}/depth`);

        url.searchParams.set("symbol", symbol);
        url.searchParams.set("limit", "10");

        return apiGet(url);
    }

    async function getRecentTrades(symbol) {
        const url = new URL(`${CONFIG.BINANCE_API}/trades`);

        url.searchParams.set("symbol", symbol);
        url.searchParams.set("limit", "10");

        return apiGet(url);
    }

    /* =====================================================
       AUTHENTICATION
       ===================================================== */

    async function signInWithGoogle() {
        if (!supabaseClient) {
            notify("Supabase is not initialized.", "error");
            return;
        }

        const button = byId("googleLoginButton");

        try {
            setButtonLoading(button, true, "Connecting...");

            const { error } = await supabaseClient.auth.signInWithOAuth({
                provider: "google",
                options: {
                    redirectTo: window.location.origin + window.location.pathname
                }
            });

            if (error) throw error;

        } catch (error) {
            console.error("Google login error:", error);
            notify(error.message || "Google login failed.", "error");
            setButtonLoading(button, false);
        }
    }

    async function signOut() {
        if (!supabaseClient) return;

        const { error } = await supabaseClient.auth.signOut();

        if (error) {
            console.error("Sign out error:", error);
            notify(error.message, "error");
            return;
        }

        state.user = null;
        state.profile = null;

        window.location.reload();
    }

    async function checkExistingSession() {
        if (!supabaseClient) {
            showAuthScreen();
            return;
        }

        try {
            const { data, error } = await supabaseClient.auth.getSession();

            if (error) throw error;

            state.user = data.session?.user || null;

            if (state.user) {
                await openApplication();
            } else {
                showAuthScreen();
            }

            supabaseClient.auth.onAuthStateChange((event, session) => {
                if (event === "SIGNED_OUT") {
                    state.user = null;
                    showAuthScreen();
                }

                if (event === "SIGNED_IN" && session?.user) {
                    state.user = session.user;
                    openApplication().catch(console.error);
                }
            });

        } catch (error) {
            console.error("Session check error:", error);
            showAuthScreen();
        }
    }

    function showAuthScreen() {
        show(byId("authScreen"));
        hide(byId("appShell"));
    }

    async function openApplication() {
        if (!state.user) return;

        hide(byId("authScreen"));
        show(byId("appShell"));

        updateProfileUI();

        await loadCloudSettings();
        await initializeChart();

        await loadMarketData();
        await loadWatchlist();
        await loadChatMessages();

        subscribeToChat();

        startMarketRefresh();

        console.log("RITEIL TRADING V9.2 initialized.");
    }

    /* =====================================================
       PROFILE
       ===================================================== */

    function updateProfileUI() {
        const user = state.user;

        if (!user) return;

        const name =
            user.user_metadata?.full_name ||
            user.user_metadata?.name ||
            user.email?.split("@")[0] ||
            "User";

        const email = user.email || "";

        setText("profileName", name);
        setText("profileEmail", email);
        setText("userName", name);
        setText("userEmail", email);

        const avatar = user.user_metadata?.avatar_url;

        const avatarElement = byId("profileAvatar");

        if (avatarElement && avatar) {
            avatarElement.src = avatar;
        }
    }

    /* =====================================================
       CLOUD SETTINGS
       ===================================================== */

    async function loadCloudSettings() {
        if (!supabaseClient || !state.user) return;

        try {
            const { data, error } = await supabaseClient
                .from("user_data")
                .select("settings,drawings")
                .eq("user_id", state.user.id)
                .maybeSingle();

            if (error) throw error;

            if (data) {
                state.settings = data.settings || {};
                state.drawings = Array.isArray(data.drawings)
                    ? data.drawings
                    : [];

                applySettings();
            }

        } catch (error) {
            console.error("Cloud settings error:", error);
        }
    }

    async function saveCloudSettings() {
        if (!supabaseClient || !state.user) return;

        try {
            const payload = {
                user_id: state.user.id,
                settings: state.settings,
                drawings: state.drawings,
                updated_at: new Date().toISOString()
            };

            const { error } = await supabaseClient
                .from("user_data")
                .upsert(payload, {
                    onConflict: "user_id"
                });

            if (error) throw error;

            notify("Settings saved.", "success");

        } catch (error) {
            console.error("Save settings error:", error);
            notify("Could not save settings: " + error.message, "error");
        }
    }

    function applySettings() {
        const theme = state.settings.theme || "dark";

        document.documentElement.dataset.theme = theme;

        const themeSelect = byId("themeSelect");

        if (themeSelect) {
            themeSelect.value = theme;
        }
    }

    /* =====================================================
       NAVIGATION
       ===================================================== */

    function openPage(pageName) {
        state.currentPage = pageName;

        document.querySelectorAll("[data-page]").forEach((page) => {
            page.classList.toggle(
                "active",
                page.dataset.page === pageName
            );
        });

        document.querySelectorAll("[data-nav]").forEach((button) => {
            button.classList.toggle(
                "active",
                button.dataset.nav === pageName
            );
        });

        if (pageName === "charts") {
            window.setTimeout(() => {
                if (state.chart) {
                    const container = byId("chart");

                    if (container) {
                        state.chart.applyOptions({
                            width: container.clientWidth,
                            height: container.clientHeight || 420
                        });
                    }
                }
            }, 50);
        }

        if (pageName === "scanner") {
            runScanner();
        }

        if (pageName === "chat") {
            loadChatMessages();
        }
    }

    /* =====================================================
       CHART INITIALIZATION
       ===================================================== */

    async function initializeChart() {
        const container = byId("chart");

        if (!container) {
            console.warn("Chart container #chart not found.");
            return;
        }

        if (!window.LightweightCharts) {
            console.error("Lightweight Charts library is missing.");
            return;
        }

        if (state.chart) {
            try {
                state.chart.remove();
            } catch (error) {
                console.warn("Previous chart cleanup:", error);
            }
        }

        state.chart = LightweightCharts.createChart(container, {
            width: container.clientWidth,
            height: container.clientHeight || 420,

            layout: {
                background: {
                    color: "transparent"
                },
                textColor: "#aab8ca"
            },

            grid: {
                vertLines: {
                    color: "rgba(120,140,170,0.08)"
                },
                horzLines: {
                    color: "rgba(120,140,170,0.08)"
                }
            },

            crosshair: {
                mode: LightweightCharts.CrosshairMode.Normal
            },

            rightPriceScale: {
                borderColor: "rgba(120,140,170,0.2)"
            },

            timeScale: {
                borderColor: "rgba(120,140,170,0.2)",
                timeVisible: true,
                secondsVisible: false
            },

            handleScroll: true,
            handleScale: true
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
            priceFormat: {
                type: "volume"
            },

            priceScaleId: "",

            scaleMargins: {
                top: 0.85,
                bottom: 0
            }
        });

        state.chart.timeScale().fitContent();

        if ("ResizeObserver" in window) {
            const observer = new ResizeObserver(() => {
                if (!state.chart || !container.isConnected) return;

                state.chart.applyOptions({
                    width: container.clientWidth,
                    height: container.clientHeight || 420
                });
            });

            observer.observe(container);
        }
    }

    /* =====================================================
       CHART DATA
       ===================================================== */

    async function loadChartData() {
        if (!state.candleSeries) return;

        try {
            const candles = await getKlines(
                state.symbol,
                state.interval,
                CONFIG.DEFAULT_LIMIT
            );

            state.candles = candles;

            state.candleSeries.setData(
                candles.map((candle) => ({
                    time: candle.time,
                    open: candle.open,
                    high: candle.high,
                    low: candle.low,
                    close: candle.close
                }))
            );

            state.volumeSeries.setData(
                candles.map((candle) => ({
                    time: candle.time,
                    value: candle.volume,
                    color: candle.close >= candle.open
                        ? "rgba(22,199,132,0.35)"
                        : "rgba(234,57,67,0.35)"
                }))
            );

            updateChartInformation();

        } catch (error) {
            console.error("Chart data error:", error);
            notify("Unable to load chart data.", "error");
        }
    }

    function updateChartInformation() {
        if (!state.candles.length) return;

        const last = state.candles[state.candles.length - 1];

        setText("chartPrice", formatPrice(last.close));
        setText("chartOpen", formatPrice(last.open));
        setText("chartHigh", formatPrice(last.high));
        setText("chartLow", formatPrice(last.low));
        setText("chartVolume", formatCompact(last.volume));
    }

    async function changeInterval(interval) {
        state.interval = interval;

        document.querySelectorAll("[data-interval]").forEach((button) => {
            button.classList.toggle(
                "active",
                button.dataset.interval === interval
            );
        });

        await loadChartData();
    }

    async function selectSymbol(symbol) {
        if (!symbol || !/^[A-Z0-9]{5,20}$/.test(symbol)) return;

        state.symbol = symbol.toUpperCase();

        setText("currentSymbol", state.symbol);
        setText("chartSymbol", state.symbol);

        await loadMarketData();
    }

    /* =====================================================
       INDICATORS
       ===================================================== */

    function calculateSMA(data, period = 20) {
        if (data.length < period) return [];

        const result = [];

        for (let i = period - 1; i < data.length; i++) {
            const slice = data.slice(i - period + 1, i + 1);

            const average =
                slice.reduce((sum, item) => sum + item.close, 0) / period;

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

        let previous =
            data.slice(0, period).reduce((sum, item) => sum + item.close, 0)
            / period;

        const result = [];

        for (let i = period - 1; i < data.length; i++) {
            if (i === period - 1) {
                result.push({
                    time: data[i].time,
                    value: previous
                });

                continue;
            }

            previous =
                (data[i].close - previous) * multiplier + previous;

            result.push({
                time: data[i].time,
                value: previous
            });
        }

        return result;
    }

    function calculateRSI(data, period = 14) {
        if (data.length <= period) return [];

        const result = [];

        let gains = 0;
        let losses = 0;

        for (let i = 1; i <= period; i++) {
            const difference = data[i].close - data[i - 1].close;

            if (difference > 0) gains += difference;
            else losses += Math.abs(difference);
        }

        let averageGain = gains / period;
        let averageLoss = losses / period;

        for (let i = period; i < data.length; i++) {
            if (i > period) {
                const difference = data[i].close - data[i - 1].close;

                const gain = Math.max(difference, 0);
                const loss = Math.max(-difference, 0);

                averageGain =
                    (averageGain * (period - 1) + gain) / period;

                averageLoss =
                    (averageLoss * (period - 1) + loss) / period;
            }

            const relativeStrength =
                averageLoss === 0 ? 100 : averageGain / averageLoss;

            const rsi = 100 - 100 / (1 + relativeStrength);

            result.push({
                time: data[i].time,
                value: rsi
            });
        }

        return result;
    }

    function updateIndicators() {
        if (!state.candles.length || !state.candleSeries) return;

        const sma = calculateSMA(state.candles, 20);
        const ema = calculateEMA(state.candles, 50);
        const rsi = calculateRSI(state.candles, 14);

        setText(
            "smaValue",
            sma.length ? formatPrice(sma[sma.length - 1].value) : "--"
        );

        setText(
            "emaValue",
            ema.length ? formatPrice(ema[ema.length - 1].value) : "--"
        );

        setText(
            "rsiValue",
            rsi.length ? rsi[rsi.length - 1].value.toFixed(2) : "--"
        );

        setText(
            "rsiStatus",
            rsi.length
                ? rsi[rsi.length - 1].value >= 70
                    ? "Overbought"
                    : rsi[rsi.length - 1].value <= 30
                        ? "Oversold"
                        : "Neutral"
                : "--"
        );
    }

    /* =====================================================
       MARKET DATA
       ===================================================== */

    async function loadMarketData() {
        try {
            const ticker = await getTicker(state.symbol);

            state.ticker = ticker;

            updateTickerUI(ticker);

            if (state.candleSeries) {
                await loadChartData();
                updateIndicators();
            }

            await loadOrderBook();
            await loadRecentTrades();

        } catch (error) {
            console.error("Market data error:", error);
        }
    }

    function updateTickerUI(ticker) {
        const price = Number(ticker.lastPrice);
        const change = Number(ticker.priceChangePercent);

        setText("currentPrice", formatPrice(price));
        setText("marketPrice", formatPrice(price));
        setText("priceChange", formatPercent(change));

        setText("marketHigh", formatPrice(ticker.highPrice));
        setText("marketLow", formatPrice(ticker.lowPrice));
        setText("marketVolume", formatCompact(ticker.volume));
        setText("marketQuoteVolume", formatCompact(ticker.quoteVolume));

        const changeElement = byId("priceChange");

        if (changeElement) {
            changeElement.classList.toggle("positive", change >= 0);
            changeElement.classList.toggle("negative", change < 0);
        }
    }

    /* =====================================================
       ORDER BOOK
       ===================================================== */

    async function loadOrderBook() {
        try {
            const data = await getOrderBook(state.symbol);

            const bids = data.bids.slice(0, 8);
            const asks = data.asks.slice(0, 8);

            const bidHTML = bids.map((item) => `
                <div class="order-row positive">
                    <span>${formatPrice(item[0])}</span>
                    <span>${formatPrice(item[1])}</span>
                </div>
            `).join("");

            const askHTML = asks.map((item) => `
                <div class="order-row negative">
                    <span>${formatPrice(item[0])}</span>
                    <span>${formatPrice(item[1])}</span>
                </div>
            `).join("");

            setHTML("orderBookBids", bidHTML);
            setHTML("orderBookAsks", askHTML);

        } catch (error) {
            console.error("Order book error:", error);
        }
    }

    /* =====================================================
       RECENT TRADES
       ===================================================== */

    async function loadRecentTrades() {
        try {
            const trades = await getRecentTrades(state.symbol);

            const html = trades.slice(-10).reverse().map((trade) => {
                const price = Number(trade.price);
                const quantity = Number(trade.qty);

                return `
                    <div class="trade-row ${trade.isBuyerMaker ? "negative" : "positive"}">
                        <span>${formatPrice(price)}</span>
                        <span>${formatPrice(quantity)}</span>
                        <span>${formatTime(Number(trade.time))}</span>
                    </div>
                `;
            }).join("");

            setHTML("recentTrades", html);

        } catch (error) {
            console.error("Recent trades error:", error);
        }
    }

    /* =====================================================
       DASHBOARD
       ===================================================== */

    async function loadDashboard() {
        await loadMarketData();

        const dashboardSymbol = byId("dashboardSymbol");

        if (dashboardSymbol) {
            dashboardSymbol.textContent = state.symbol;
        }
    }

    /* =====================================================
       WATCHLIST
       ===================================================== */

    async function loadWatchlist() {
        const container = byId("watchlist");

        if (!container) return;

        const results = await Promise.allSettled(
            state.watchlist.map(async (symbol) => ({
                symbol,
                ticker: await getTicker(symbol)
            }))
        );

        const html = results
            .filter((result) => result.status === "fulfilled")
            .map((result) => {
                const { symbol, ticker } = result.value;

                const change = Number(ticker.priceChangePercent);

                return `
                    <div class="watchlist-row" data-symbol="${escapeHTML(symbol)}">
                        <span>${escapeHTML(symbol)}</span>
                        <span>${formatPrice(ticker.lastPrice)}</span>
                        <span class="${change >= 0 ? "positive" : "negative"}">
                            ${formatPercent(change)}
                        </span>
                    </div>
                `;
            })
            .join("");

        container.innerHTML = html || "<p>No market data available.</p>";

        container.querySelectorAll("[data-symbol]").forEach((element) => {
            element.addEventListener("click", () => {
                selectSymbol(element.dataset.symbol);
            });
        });
    }

    function addToWatchlist(symbol) {
        const normalized = String(symbol || "").toUpperCase();

        if (!/^[A-Z0-9]{5,20}$/.test(normalized)) return;

        if (!state.watchlist.includes(normalized)) {
            state.watchlist.push(normalized);
            loadWatchlist();
        }
    }

    /* =====================================================
       MARKET SCANNER
       ===================================================== */

    async function runScanner() {
        const container = byId("scannerResults");

        if (!container) return;

        container.innerHTML = "<p>Scanning market data...</p>";

        const symbols = [
            "BTCUSDT",
            "ETHUSDT",
            "BNBUSDT",
            "SOLUSDT",
            "XRPUSDT",
            "ADAUSDT",
            "DOGEUSDT",
            "LINKUSDT"
        ];

        const results = await Promise.allSettled(
            symbols.map(async (symbol) => {
                const ticker = await getTicker(symbol);

                return {
                    symbol,
                    price: Number(ticker.lastPrice),
                    change: Number(ticker.priceChangePercent),
                    volume: Number(ticker.quoteVolume)
                };
            })
        );

        const rows = results
            .filter((result) => result.status === "fulfilled")
            .map((result) => result.value)
            .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

        container.innerHTML = rows.map((item) => `
            <div class="scanner-row" data-symbol="${escapeHTML(item.symbol)}">
                <span>${escapeHTML(item.symbol)}</span>
                <span>${formatPrice(item.price)}</span>
                <span class="${item.change >= 0 ? "positive" : "negative"}">
                    ${formatPercent(item.change)}
                </span>
                <span>${formatCompact(item.volume)}</span>
            </div>
        `).join("");

        container.querySelectorAll("[data-symbol]").forEach((element) => {
            element.addEventListener("click", () => {
                selectSymbol(element.dataset.symbol);
                openPage("charts");
            });
        });
    }

    /* =====================================================
       COMMUNITY CHAT
       ===================================================== */

    function renderChatMessage(message) {
        const username = escapeHTML(message.username || "User");
        const text = escapeHTML(message.message || "");
        const createdAt = formatTime(message.created_at);

        const ownMessage =
            state.user && message.user_id === state.user.id;

        return `
            <div class="chat-message ${ownMessage ? "own-message" : ""}">
                <div class="chat-message-header">
                    <strong>${username}</strong>
                    <small>${escapeHTML(createdAt)}</small>
                </div>
                <div class="chat-message-text">${text}</div>
            </div>
        `;
    }

    async function loadChatMessages() {
        if (!supabaseClient || !state.user || state.chatLoading) return;

        const container = byId("chatMessages");

        if (!container) return;

        state.chatLoading = true;

        try {
            const { data, error } = await supabaseClient
                .from("chat_messages")
                .select("id,user_id,user_email,username,message,created_at")
                .order("created_at", { ascending: true })
                .limit(CONFIG.CHAT_LIMIT);

            if (error) throw error;

            container.innerHTML = (data || [])
                .map(renderChatMessage)
                .join("");

            container.scrollTop = container.scrollHeight;

        } catch (error) {
            console.error("Chat loading error:", error);

            const notice = byId("chatNotice");

            if (notice) {
                notice.textContent = "Chat could not be loaded: " + error.message;
            }

        } finally {
            state.chatLoading = false;
        }
    }

    async function sendChatMessage(event) {
        if (event) event.preventDefault();

        if (!supabaseClient || !state.user) {
            notify("Sign in to send messages.", "error");
            return;
        }

        const input = byId("chatInput");

        if (!input) return;

        const message = input.value.trim();

        if (!message) return;

        if (message.length > CONFIG.MAX_MESSAGE_LENGTH) {
            notify("Message is too long.", "error");
            return;
        }

        const button = byId("chatSendButton");

        try {
            setButtonLoading(button, true, "Sending...");

            const username =
                state.user.user_metadata?.full_name ||
                state.user.user_metadata?.name ||
                state.user.email?.split("@")[0] ||
                "User";

            const { error } = await supabaseClient
                .from("chat_messages")
                .insert({
                    user_id: state.user.id,
                    user_email: state.user.email,
                    username,
                    message
                });

            if (error) throw error;

            input.value = "";

            await loadChatMessages();

        } catch (error) {
            console.error("Chat send error:", error);
            notify("Message not sent: " + error.message, "error");

        } finally {
            setButtonLoading(button, false);
        }
    }

    function subscribeToChat() {
        if (!supabaseClient || !state.user) return;

        if (state.realtimeChannel) {
            supabaseClient.removeChannel(state.realtimeChannel);
            state.realtimeChannel = null;
        }

        state.realtimeChannel = supabaseClient
            .channel("riteil-chat-" + state.user.id)
            .on(
                "postgres_changes",
                {
                    event: "INSERT",
                    schema: "public",
                    table: "chat_messages"
                },
                () => {
                    loadChatMessages();
                }
            )
            .subscribe((status) => {
                console.log("Chat realtime status:", status);
            });
    }

    /* =====================================================
       THEME
       ===================================================== */

    async function changeTheme(theme) {
        const allowed = ["dark", "light", "midnight"];

        if (!allowed.includes(theme)) return;

        document.documentElement.dataset.theme = theme;

        state.settings.theme = theme;

        await saveCloudSettings();
    }

    /* =====================================================
       REFRESH
       ===================================================== */

    function startMarketRefresh() {
        if (state.marketTimer) {
            clearInterval(state.marketTimer);
        }

        state.marketTimer = setInterval(() => {
            if (!state.user) return;

            loadMarketData().catch(console.error);
            loadWatchlist().catch(console.error);

        }, CONFIG.REFRESH_INTERVAL);
    }

    /* =====================================================
       EVENT LISTENERS
       ===================================================== */

    function bindEvents() {
        const googleButton = byId("googleLoginButton");

        if (googleButton) {
            googleButton.addEventListener("click", signInWithGoogle);
        }

        const logoutButton = byId("logoutButton");

        if (logoutButton) {
            logoutButton.addEventListener("click", signOut);
        }

        const chatForm = byId("chatForm");

        if (chatForm) {
            chatForm.addEventListener("submit", sendChatMessage);
        }

        const themeSelect = byId("themeSelect");

        if (themeSelect) {
            themeSelect.addEventListener("change", (event) => {
                changeTheme(event.target.value);
            });
        }

        document.querySelectorAll("[data-nav]").forEach((button) => {
            button.addEventListener("click", () => {
                openPage(button.dataset.nav);
            });
        });

        document.querySelectorAll("[data-interval]").forEach((button) => {
            button.addEventListener("click", () => {
                changeInterval(button.dataset.interval);
            });
        });

        document.querySelectorAll("[data-symbol]").forEach((button) => {
            button.addEventListener("click", () => {
                selectSymbol(button.dataset.symbol);
            });
        });

        const symbolInput = byId("symbolInput");

        if (symbolInput) {
            symbolInput.addEventListener("keydown", (event) => {
                if (event.key === "Enter") {
                    selectSymbol(symbolInput.value.trim().toUpperCase());
                }
            });
        }

        const refreshButton = byId("refreshMarketButton");

        if (refreshButton) {
            refreshButton.addEventListener("click", () => {
                loadMarketData();
                loadWatchlist();
            });
        }

        const scannerButton = byId("scannerRefreshButton");

        if (scannerButton) {
            scannerButton.addEventListener("click", runScanner);
        }

        const addWatchlistButton = byId("addWatchlistButton");

        if (addWatchlistButton) {
            addWatchlistButton.addEventListener("click", () => {
                const input = byId("watchlistSymbolInput");

                if (!input) return;

                addToWatchlist(input.value);
                input.value = "";
            });
        }

        const saveSettingsButton = byId("saveSettingsButton");

        if (saveSettingsButton) {
            saveSettingsButton.addEventListener("click", saveCloudSettings);
        }
    }

    /* =====================================================
       INITIALIZATION
       ===================================================== */

    async function initializeApplication() {
        bindEvents();

        if (!supabaseClient) {
            showAuthScreen();
            notify("Supabase connection is unavailable.", "error");
            return;
        }

        await checkExistingSession();
    }

    /* =====================================================
       PUBLIC APPLICATION API
       ===================================================== */

    window.RITEIL = {
        version: "9.2",

        signOut,
        openPage,
        selectSymbol,
        changeInterval,
        loadMarketData,
        loadWatchlist,
        runScanner,
        addToWatchlist,
        saveCloudSettings,

        getState: () => ({
            user: state.user,
            symbol: state.symbol,
            interval: state.interval,
            currentPage: state.currentPage
        })
    };

    /* =====================================================
       START
       ===================================================== */

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            initializeApplication,
            { once: true }
        );
    } else {
        initializeApplication();
    }

})();
