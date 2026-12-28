
(function () {
    "use strict";

    const SUPABASE_URL = "https://hvxnyxifktekuyulrjze.supabase.co";
    const SUPABASE_KEY = "sb_publishable_Qhv_6EpwYHY2n3eD0xxlmA_Q_FfyJtv";

    const STORAGE_KEY = "ustatop_online_visitor";

    function getVisitorId() {
        let id = localStorage.getItem(STORAGE_KEY);

        if (!id) {
            id = crypto.randomUUID();
            localStorage.setItem(STORAGE_KEY, id);
        }

        return id;
    }

    async function updateOnline() {
        try {
            const response = await fetch(
                SUPABASE_URL + "/rest/v1/rpc/heartbeat_site_visitor",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "apikey": SUPABASE_KEY,
                        "Authorization": "Bearer " + SUPABASE_KEY
                    },
                    body: JSON.stringify({
                        p_visitor_id: getVisitorId()
                    })
                }
            );

            if (!response.ok) {
                throw new Error("Supabase: " + response.status);
            }

            const count = await response.json();

            const counter = document.getElementById("ustatop-online-count");

            if (counter) {
                counter.textContent = count;
            }

        } catch (error) {
            console.error("USTATOP online counter:", error);
        }
    }

    function start() {
        updateOnline();
        setInterval(updateOnline, 30000);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start);
    } else {
        start();
    }
})();
