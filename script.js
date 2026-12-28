"use strict";

/* =====================================
   USTATOP — OHANGARAN
   VERSION 1.7
   RU / UZ LANGUAGE + SUPABASE
   MASTERS + SEARCH + REVIEWS
   REGISTRATION + CLIENT ORDERS + MAP
===================================== */

document.addEventListener("DOMContentLoaded", async () => {

    const searchInput = document.getElementById("searchInput");
    const searchBtn = document.getElementById("searchBtn");
    const resetSearch = document.getElementById("resetSearch");

    const masterGrid = document.getElementById("masterGrid");
    const resultsCount = document.getElementById("resultsCount");
    const emptyState = document.getElementById("emptyState");

    const menuBtn = document.getElementById("menuBtn");
    const mainNav = document.getElementById("mainNav");
    const languageSwitch = document.getElementById("languageSwitch");
    const joinBtn = document.getElementById("joinBtn");
    const toast = document.getElementById("toast");

    const client = window.supabaseClient;

    let activeCategory = "all";
    let toastTimer;
    let allMasters = [];
    let currentLanguage = "ru";

    // ORDER SYSTEM
    let selectedMasterForOrder = null;
    let orderMap = null;
    let orderMarker = null;
    let orderCoordinates = null;

    const categories = [
        "Электрика",
        "Сантехника",
        "Ремонт",
        "Строительство",
        "Авто",
        "Уборка"
    ];

    /* =====================================
       TRANSLATIONS
    ===================================== */

    const translations = {

        ru: {
            nav_home: "Главная",
            nav_categories: "Категории",
            nav_masters: "Мастера",
            nav_about: "О проекте",

            location: "Ташкентская область · Ахангаран",

            hero_title: "Найди своего<br><span>мастера.</span>",
            hero_description: "Все необходимые услуги в одном месте. Находи специалистов своего города и связывайся с ними через USTATOP.",

            search_placeholder: "Например: электрик, сантехник...",
            search_button: "Найти мастера",

            feature_search: "✓ Удобный поиск",
            feature_local: "✓ Местные специалисты",

            art_electric: "Электрика",
            art_services: "Услуги специалистов",
            art_nearby: "Мастер рядом",
            art_city: "Твой город. Твои специалисты.",
            art_home: "Услуги для дома",
            art_comfort: "Всё для твоего комфорта",

            directions: "НАПРАВЛЕНИЯ",
            popular_categories: "Популярные категории",
            choose_service: "Выбери услугу, которая тебе нужна.",

            cat_electric: "Электрика",
            cat_electric_desc: "Монтаж и ремонт",
            cat_plumbing: "Сантехника",
            cat_plumbing_desc: "Трубы и оборудование",
            cat_repair: "Ремонт",
            cat_repair_desc: "Отделка помещений",
            cat_building: "Строительство",
            cat_building_desc: "Строительные работы",
            cat_auto: "Автоуслуги",
            cat_auto_desc: "Автомастерские",
            cat_cleaning: "Уборка",
            cat_cleaning_desc: "Услуги для дома",

            masters_title: "Каталог специалистов",
            masters_description: "Здесь размещаются анкеты мастеров Ахангарана.",
            demo_profiles: "Демонстрационные профили",
            reset_filter: "Сбросить фильтр",
            demo_profile: "Демонстрационный профиль",
            demo_example: "Пример карточки",
            details: "Подробнее ↗",
            nothing_found: "Ничего не найдено",
            try_search: "Попробуй изменить поисковый запрос.",
            catalog_note: "Внимание: демонстрационные профили будут заменены реальными зарегистрированными специалистами.",

            our_idea: "НАША ИДЕЯ",
            about_title: "Хороший мастер<br>всегда рядом.",
            about_description: "USTATOP — проект, созданный для удобного поиска специалистов и услуг в Ахангаране. Мы объединяем жителей и местных мастеров на одной платформе.",

            community: "СООБЩЕСТВО USTATOP",
            join_title: "Ты мастер? Присоединяйся!",
            join_description: "Зарегистрируй профиль и получай заявки от клиентов через USTATOP.",
            join_button: "Стать мастером ↗",

            rights: "Все права защищены.",

            found: "Найдено профилей",
            loading: "Загружаем мастеров...",
            database_error: "Не удалось подключить базу данных.",
            no_masters: "Пока нет зарегистрированных мастеров.",
            search_reset: "Фильтры сброшены.",

            master: "Мастер",
            services: "Услуги",
            city: "Город",
            experience: "Опыт работы",
            years: "лет",
            about_master: "О мастере",
            no_description: "Описание пока не добавлено.",
            verified: "✓ Проверенный мастер",
            phone: "Телефон мастера",
            call: "Позвонить мастеру",
            no_phone: "Номер телефона пока не опубликован.",

            reviews: "Отзывы и рейтинг",
            reviews_unavailable: "Отзывы временно недоступны.",
            loading_reviews: "Загружаем отзывы...",
            approved_reviews: "одобренных отзывов",
            no_reviews: "Пока нет отзывов",
            first_review: "Стань первым, кто оставит отзыв об этом мастере.",
            visitor: "Посетитель",
            review_error: "Не удалось загрузить отзывы. Попробуй обновить страницу.",

            leave_review: "Оставить отзыв",
            your_name: "Твоё имя",
            name_placeholder: "Например: Али",
            master_rating: "Оценка мастера",
            choose_rating: "Выбери оценку",
            excellent: "Отлично",
            good: "Хорошо",
            normal: "Нормально",
            bad: "Плохо",
            very_bad: "Очень плохо",
            your_comment: "Твой комментарий",
            comment_placeholder: "Расскажи о своём опыте...",
            send_review: "Отправить отзыв",
            sending: "Отправляем...",
            saving_review: "Сохраняем отзыв...",
            review_note: "Отзыв появится на сайте после проверки администратором.",
            review_thanks: "Спасибо! Отзыв отправлен и ожидает проверки администратора.",
            review_connection_error: "Ошибка подключения к базе данных.",
            review_name_error: "Имя должно содержать от 2 до 80 символов.",
            review_rating_error: "Выбери оценку от 1 до 5.",
            review_comment_error: "Комментарий должен содержать от 5 до 1000 символов.",
            review_retry: "Повторить отправку",
            review_sent: "Отзыв отправлен",

            registration_title: "Стать мастером",
            registration_description: "Заполни анкету. После проверки заявка может быть опубликована в каталоге.",
            full_name: "Имя и фамилия",
            full_name_placeholder: "Например: Али Валиев",
            email: "Email",
            phone_number: "Номер телефона",
            category: "Категория услуг",
            choose_category: "Выбери категорию",
            work_experience: "Опыт работы (лет)",
            service_description: "Описание услуг",
            service_placeholder: "Расскажи, какие услуги оказываешь...",
            adult_confirmation: "Мне исполнилось 18 лет. Я согласен на обработку указанных данных и публикацию контактного номера только после отдельного подтверждения.",
            submit_application: "Отправить заявку",
            application_sending: "Отправка...",
            application_sent: "Отправлено",
            application_success: "Заявка успешно отправлена! Она ожидает проверки.",
            application_waiting: "Отправляем заявку...",
            application_error: "Не удалось отправить заявку: ",
            age_error: "Подтверди возраст и согласие.",
            category_error: "Выбери правильную категорию.",
            email_error: "Введи правильный Email.",
            fields_error: "Проверь правильность заполнения полей.",
            phone_error: "Проверь номер телефона.",
            supabase_error: "Ошибка: Supabase не подключён.",
            close: "Закрыть",
            login_later: "Вход в аккаунт добавим отдельным обновлением.",
            database_not_connected: "Supabase не подключён.",
            loading_error: "Ошибка загрузки мастеров.",

            // CLIENT ORDERS
            order_button: "Заказать услугу",
            order_title: "Оформление заказа",
            order_name: "Ваше имя",
            order_phone: "Ваш телефон",
            order_address: "Адрес выполнения работы",
            order_description: "Что необходимо сделать?",
            order_map: "Укажите место на карте",
            order_map_hint: "Нажмите на карту или передвиньте метку.",
            order_submit: "Отправить заказ",
            order_sending: "Отправляем заказ...",
            order_success: "Заказ успешно отправлен! Мастер получил вашу заявку.",
            order_error: "Не удалось отправить заказ: ",
            order_name_error: "Введите имя от 2 до 80 символов.",
            order_phone_error: "Проверьте номер телефона.",
            order_address_error: "Укажите адрес.",
            order_description_error: "Опишите работу (от 5 до 1500 символов).",
            order_location_error: "Обязательно укажите точку на карте.",
            order_master_error: "Мастер не найден.",
            order_select_master: "Выбранный мастер",
            order_close: "Закрыть"
        },

        uz: {
            nav_home: "Bosh sahifa",
            nav_categories: "Kategoriyalar",
            nav_masters: "Ustalar",
            nav_about: "Loyiha haqida",

            location: "Toshkent viloyati · Ohangaron",

            hero_title: "O‘zingga mos<br><span>ustani top.</span>",
            hero_description: "Barcha kerakli xizmatlar bir joyda. Shaharingizdagi mutaxassislarni toping va USTATOP orqali ular bilan bog‘laning.",

            search_placeholder: "Masalan: elektrik, santexnik...",
            search_button: "Ustani topish",

            feature_search: "✓ Qulay qidiruv",
            feature_local: "✓ Mahalliy mutaxassislar",

            art_electric: "Elektr xizmatlari",
            art_services: "Mutaxassislar xizmatlari",
            art_nearby: "Yaqindagi usta",
            art_city: "Sening shahring. Sening ustalaring.",
            art_home: "Uy xizmatlari",
            art_comfort: "Sizning qulayligingiz uchun",

            directions: "YO‘NALISHLAR",
            popular_categories: "Mashhur kategoriyalar",
            choose_service: "Kerakli xizmat turini tanlang.",

            cat_electric: "Elektrik",
            cat_electric_desc: "O‘rnatish va ta'mirlash",
            cat_plumbing: "Santexnika",
            cat_plumbing_desc: "Quvurlar va jihozlar",
            cat_repair: "Ta'mirlash",
            cat_repair_desc: "Xonalarni ta'mirlash",
            cat_building: "Qurilish",
            cat_building_desc: "Qurilish ishlari",
            cat_auto: "Avtoxizmatlar",
            cat_auto_desc: "Avtomobil ustaxonalari",
            cat_cleaning: "Tozalash",
            cat_cleaning_desc: "Uy xizmatlari",

            masters_title: "Mutaxassislar katalogi",
            masters_description: "Bu yerda Ohangaron ustalarining profillari joylashtiriladi.",
            demo_profiles: "Namuna profillar",
            reset_filter: "Filtrni tozalash",
            demo_profile: "Namuna profil",
            demo_example: "Namuna karta",
            details: "Batafsil ↗",
            nothing_found: "Hech narsa topilmadi",
            try_search: "Qidiruv so‘zini o‘zgartirib ko‘ring.",
            catalog_note: "Diqqat: namuna profillar o‘rniga ro‘yxatdan o‘tgan haqiqiy mutaxassislar joylashtiriladi.",

            our_idea: "BIZNING G‘OYAMIZ",
            about_title: "Yaxshi usta<br>doimo yaqinda.",
            about_description: "USTATOP — Ohangaronda mutaxassislar va xizmatlarni qulay topish uchun yaratilgan loyiha. Biz shahar aholisi va mahalliy ustalarni yagona platformada birlashtiramiz.",

            community: "USTATOP JAMOASI",
            join_title: "Siz ustamisiz? Bizga qo‘shiling!",
            join_description: "Profilingizni ro‘yxatdan o‘tkazing va USTATOP orqali mijozlardan buyurtmalar oling.",
            join_button: "Usta bo‘lish ↗",

            rights: "Barcha huquqlar himoyalangan.",

            found: "Topilgan profillar",
            loading: "Ustalar yuklanmoqda...",
            database_error: "Ma'lumotlar bazasiga ulanib bo‘lmadi.",
            no_masters: "Hozircha ro‘yxatdan o‘tgan ustalar yo‘q.",
            search_reset: "Filtrlar tozalandi.",

            master: "Usta",
            services: "Xizmatlar",
            city: "Shahar",
            experience: "Ish tajribasi",
            years: "yil",
            about_master: "Usta haqida",
            no_description: "Hozircha tavsif qo‘shilmagan.",
            verified: "✓ Tasdiqlangan usta",
            phone: "Ustaning telefoni",
            call: "Ustaga qo‘ng‘iroq qilish",
            no_phone: "Telefon raqami hozircha e'lon qilinmagan.",

            reviews: "Fikrlar va reyting",
            reviews_unavailable: "Fikrlar vaqtincha mavjud emas.",
            loading_reviews: "Fikrlar yuklanmoqda...",
            approved_reviews: "tasdiqlangan fikr",
            no_reviews: "Hozircha fikrlar yo‘q",
            first_review: "Bu usta haqida birinchi bo‘lib fikr bildiring.",
            visitor: "Foydalanuvchi",
            review_error: "Fikrlarni yuklab bo‘lmadi. Sahifani yangilab ko‘ring.",

            leave_review: "Fikr qoldirish",
            your_name: "Ismingiz",
            name_placeholder: "Masalan: Ali",
            master_rating: "Ustaga baho",
            choose_rating: "Bahoni tanlang",
            excellent: "A'lo",
            good: "Yaxshi",
            normal: "Qoniqarli",
            bad: "Yomon",
            very_bad: "Juda yomon",
            your_comment: "Izohingiz",
            comment_placeholder: "Tajribangiz haqida yozing...",
            send_review: "Fikrni yuborish",
            sending: "Yuborilmoqda...",
            saving_review: "Fikr saqlanmoqda...",
            review_note: "Fikr administrator tekshiruvidan so‘ng saytda ko‘rinadi.",
            review_thanks: "Rahmat! Fikringiz yuborildi va administrator tekshiruvini kutmoqda.",
            review_connection_error: "Ma'lumotlar bazasiga ulanishda xatolik.",
            review_name_error: "Ism 2 dan 80 tagacha belgidan iborat bo‘lishi kerak.",
            review_rating_error: "1 dan 5 gacha bahoni tanlang.",
            review_comment_error: "Izoh 5 dan 1000 tagacha belgidan iborat bo‘lishi kerak.",
            review_retry: "Qayta yuborish",
            review_sent: "Fikr yuborildi",

            registration_title: "Usta bo‘lish",
            registration_description: "Anketani to‘ldiring. Tekshiruvdan so‘ng ariza katalogda e'lon qilinishi mumkin.",
            full_name: "Ism va familiya",
            full_name_placeholder: "Masalan: Ali Valiyev",
            email: "Email",
            phone_number: "Telefon raqami",
            category: "Xizmat kategoriyasi",
            choose_category: "Kategoriyani tanlang",
            work_experience: "Ish tajribasi (yil)",
            service_description: "Xizmatlar tavsifi",
            service_placeholder: "Qanday xizmatlar ko‘rsatishingizni yozing...",
            adult_confirmation: "Men 18 yoshga to‘lganman. Ko‘rsatilgan ma'lumotlarni qayta ishlashga va kontakt raqamimni faqat alohida tasdiqdan keyin e'lon qilishga roziman.",
            submit_application: "Arizani yuborish",
            application_sending: "Yuborilmoqda...",
            application_sent: "Yuborildi",
            application_success: "Ariza muvaffaqiyatli yuborildi! U tekshiruvni kutmoqda.",
            application_waiting: "Ariza yuborilmoqda...",
            application_error: "Arizani yuborib bo‘lmadi: ",
            age_error: "Yosh va rozilikni tasdiqlang.",
            category_error: "To‘g‘ri kategoriyani tanlang.",
            email_error: "To‘g‘ri Email kiriting.",
            fields_error: "Maydonlar to‘g‘ri to‘ldirilganini tekshiring.",
            phone_error: "Telefon raqamini tekshiring.",
            supabase_error: "Xatolik: Supabase ulanmagan.",
            close: "Yopish",
            login_later: "Akkauntga kirish keyingi yangilanishda qo‘shiladi.",
            database_not_connected: "Supabase ulanmagan.",
            loading_error: "Ustalarni yuklashda xatolik.",

            // CLIENT ORDERS
            order_button: "Xizmatga buyurtma berish",
            order_title: "Buyurtmani rasmiylashtirish",
            order_name: "Ismingiz",
            order_phone: "Telefon raqamingiz",
            order_address: "Ish bajariladigan manzil",
            order_description: "Qanday ish bajarilishi kerak?",
            order_map: "Xaritada joyni belgilang",
            order_map_hint: "Xaritani bosing yoki belgini suring.",
            order_submit: "Buyurtmani yuborish",
            order_sending: "Buyurtma yuborilmoqda...",
            order_success: "Buyurtma muvaffaqiyatli yuborildi!",
            order_error: "Buyurtmani yuborib bo‘lmadi: ",
            order_name_error: "Ism 2 dan 80 tagacha belgidan iborat bo‘lishi kerak.",
            order_phone_error: "Telefon raqamini tekshiring.",
            order_address_error: "Manzilni kiriting.",
            order_description_error: "Ishni 5 dan 1500 tagacha belgida tasvirlang.",
            order_location_error: "Xaritada joyni albatta belgilang.",
            order_master_error: "Usta topilmadi.",
            order_select_master: "Tanlangan usta",
            order_close: "Yopish"
        }
    };

    /* =====================================
       TRANSLATION HELPER
    ===================================== */

    function t(key) {
        return translations[currentLanguage]?.[key]
            || translations.ru[key]
            || key;
    }

    /* =====================================
       LANGUAGE SWITCH STYLES
    ===================================== */

    const languageStyle = document.createElement("style");

    languageStyle.textContent = `
        .language-switch {
            position:relative;
            display:flex;
            align-items:center;
            isolation:isolate;
        }

        .language-option {
            position:relative;
            z-index:2;
            cursor:pointer;
            transition:color .25s ease, opacity .25s ease;
        }

        .language-indicator {
            transition:transform .3s ease;
        }

        [data-i18n] {
            transition:opacity .18s ease, transform .18s ease;
        }

        [data-i18n].language-changing {
            opacity:0;
            transform:translateY(4px);
        }
    `;

    document.head.appendChild(languageStyle);

    /* =====================================
       APPLY LANGUAGE
    ===================================== */

    function applyLanguage(lang, save = true) {

        if (!translations[lang]) {
            lang = "ru";
        }

        currentLanguage = lang;

        document.documentElement.lang = lang;

        document.querySelectorAll("[data-i18n]").forEach(element => {

            const key = element.dataset.i18n;
            const translated = translations[lang][key];

            if (translated === undefined) return;

            element.classList.add("language-changing");

            setTimeout(() => {

                if (key === "hero_title" || key === "about_title") {
                    element.innerHTML = translated;
                } else {
                    element.textContent = translated;
                }

                element.classList.remove("language-changing");

            }, 120);
        });

        document.querySelectorAll("[data-i18n-placeholder]").forEach(element => {

            const key = element.dataset.i18nPlaceholder;
            const translated = translations[lang][key];

            if (translated !== undefined) {
                element.placeholder = translated;
            }
        });

        document.querySelectorAll(".language-option").forEach(button => {

            const active = button.dataset.lang === lang;

            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });

        const indicator = languageSwitch?.querySelector(".language-indicator");

        if (indicator) {
            indicator.style.transform =
                lang === "uz" ? "translateX(100%)" : "translateX(0)";
        }

        if (save) {
            try {
                localStorage.setItem("ustatop_language", lang);
            } catch (error) {
                console.warn("Language preference could not be saved.");
            }
        }

        updateDynamicText();
    }

    /* =====================================
       DYNAMIC ELEMENT TRANSLATION
    ===================================== */

    function updateDynamicText() {

        document.querySelectorAll(".master-details-dynamic").forEach(element => {
            const key = element.dataset.translateKey;
            if (key) element.textContent = t(key);
        });

        const modal = document.getElementById("ustaRegistrationModal");

        if (modal) {
            const title = modal.querySelector("[data-registration-title]");
            const description = modal.querySelector("[data-registration-description]");
            const submit = document.getElementById("ustaSubmitButton");

            if (title) title.textContent = t("registration_title");
            if (description) description.textContent = t("registration_description");

            if (submit && !submit.disabled) {
                submit.textContent = t("submit_application");
            }
        }

        updateOrderLanguage();
    }

    /* =====================================
       LANGUAGE BUTTON EVENTS
    ===================================== */

    languageSwitch?.querySelectorAll("[data-lang]").forEach(button => {

        button.addEventListener("click", () => {
            applyLanguage(button.dataset.lang);
        });

    });

    let savedLanguage = "ru";

    try {
        savedLanguage = localStorage.getItem("ustatop_language") || "ru";
    } catch (error) {
        savedLanguage = "ru";
    }

    /* =====================================
       NOTIFICATION
    ===================================== */

    function showToast(message) {

        if (!toast) {
            alert(message);
            return;
        }

        toast.textContent = message;
        toast.classList.add("show");

        clearTimeout(toastTimer);

        toastTimer = setTimeout(() => {
            toast.classList.remove("show");
        }, 3500);
    }

    /* =====================================
       NORMALIZE
    ===================================== */

    function normalize(value) {
        return String(value || "").trim().toLowerCase();
    }

    /* =====================================
       DATE FORMAT
    ===================================== */

    function formatReviewDate(value) {

        if (!value) return "";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return "";

        return date.toLocaleDateString(
            currentLanguage === "uz" ? "uz-UZ" : "ru-RU",
            {
                day: "numeric",
                month: "long",
                year: "numeric"
            }
        );
    }

    /* =====================================
       CREATE ELEMENT
    ===================================== */

    function createElement(tag, text, styles) {

        const element = document.createElement(tag);

        if (text !== undefined && text !== null) {
            element.textContent = text;
        }

        if (styles) {
            element.style.cssText = styles;
        }

        return element;
    }

    /* =====================================
       MODAL STYLES
    ===================================== */

    function createDetailsModal() {

        if (document.getElementById("ustaDetailsModal")) return;

        const modal = document.createElement("div");

        modal.id = "ustaDetailsModal";

        modal.style.cssText = `
            position:fixed;
            inset:0;
            z-index:10000;
            display:none;
            align-items:center;
            justify-content:center;
            padding:18px;
            background:rgba(3,10,22,.88);
            overflow-y:auto;
            backdrop-filter:blur(7px);
        `;

        modal.innerHTML = `
            <div id="ustaDetailsContent" style="
                width:100%;
                max-width:500px;
                box-sizing:border-box;
                background:#101d31;
                border:1px solid #263d5d;
                border-radius:20px;
                padding:26px;
                color:#e8f1ff;
                position:relative;
                margin:auto;
                box-shadow:0 20px 70px rgba(0,0,0,.5);
                max-height:90vh;
                overflow-y:auto;
            ">

                <button id="ustaDetailsClose"
                    type="button"
                    aria-label="Close"
                    style="
                        position:absolute;
                        top:13px;
                        right:16px;
                        border:0;
                        background:transparent;
                        color:#fff;
                        font-size:28px;
                        cursor:pointer;
                    ">×</button>

                <div id="ustaDetailsAvatar" style="
                    width:68px;
                    height:68px;
                    display:flex;
                    align-items:center;
                    justify-content:center;
                    border-radius:18px;
                    background:linear-gradient(135deg,#3986ff,#16b9df);
                    color:white;
                    font-size:29px;
                    font-weight:800;
                    margin-bottom:16px;
                ">М</div>

                <div id="ustaVerified" style="
                    color:#42c99a;
                    font-size:12px;
                    margin-bottom:8px;
                "></div>

                <h2 id="ustaDetailsName" style="
                    margin:0 35px 12px 0;
                    font-size:23px;
                    overflow-wrap:anywhere;
                "></h2>

                <div id="ustaDetailsCategory" style="
                    display:inline-block;
                    padding:7px 13px;
                    border-radius:20px;
                    background:rgba(57,134,255,.13);
                    color:#69aaff;
                    font-size:13px;
                    margin-bottom:18px;
                "></div>

                <div style="
                    display:grid;
                    grid-template-columns:1fr 1fr;
                    gap:12px;
                    margin-bottom:20px;
                ">

                    <div style="
                        background:#0b1729;
                        border:1px solid #24364f;
                        border-radius:12px;
                        padding:13px;
                    ">
                        <div id="ustaCityLabel" style="color:#91a8c4;font-size:12px;"></div>
                        <div id="ustaDetailsCity" style="margin-top:7px;font-weight:700;"></div>
                    </div>

                    <div style="
                        background:#0b1729;
                        border:1px solid #24364f;
                        border-radius:12px;
                        padding:13px;
                    ">
                        <div id="ustaExperienceLabel" style="color:#91a8c4;font-size:12px;"></div>
                        <div id="ustaDetailsExperience" style="margin-top:7px;font-weight:700;"></div>
                    </div>

                </div>

                <h3 id="ustaAboutLabel" style="font-size:15px;margin-bottom:9px;"></h3>

                <p id="ustaDetailsDescription" style="
                    color:#aabbd1;
                    font-size:14px;
                    line-height:1.7;
                    overflow-wrap:anywhere;
                    white-space:pre-wrap;
                    margin:0 0 20px;
                "></p>

                <div id="ustaDetailsContactArea"></div>

                <div id="ustaReviewsArea" style="
                    margin-top:26px;
                    padding-top:22px;
                    border-top:1px solid #263d5d;
                "></div>

            </div>
        `;

        document.body.appendChild(modal);

        document.getElementById("ustaDetailsClose")
            .addEventListener("click", closeDetailsModal);

        modal.addEventListener("click", event => {
            if (event.target === modal) closeDetailsModal();
        });
    }

    /* =====================================
       OPEN MASTER DETAILS
    ===================================== */

    function openDetailsModal(master) {

        createDetailsModal();

        const modal = document.getElementById("ustaDetailsModal");

        document.getElementById("ustaDetailsAvatar").textContent =
            String(master.full_name || "М").trim().charAt(0).toUpperCase();

        document.getElementById("ustaDetailsName").textContent =
            master.full_name || t("master");

        document.getElementById("ustaVerified").textContent = t("verified");

        document.getElementById("ustaDetailsCategory").textContent =
            master.category || t("services");

        document.getElementById("ustaCityLabel").textContent = t("city");
        document.getElementById("ustaExperienceLabel").textContent = t("experience");
        document.getElementById("ustaAboutLabel").textContent = t("about_master");

        document.getElementById("ustaDetailsCity").textContent =
            master.city || "Ohangaron";

        document.getElementById("ustaDetailsExperience").textContent =
            (Number(master.experience) || 0) + " " + t("years");

        document.getElementById("ustaDetailsDescription").textContent =
            master.description || t("no_description");

        const contactArea = document.getElementById("ustaDetailsContactArea");

        contactArea.replaceChildren();

        // ORDER BUTTON
        const orderButton = createElement(
            "button",
            t("order_button"),
            `
                display:block;
                width:100%;
                box-sizing:border-box;
                padding:14px;
                margin-bottom:12px;
                border:0;
                border-radius:10px;
                background:linear-gradient(135deg,#3986ff,#16b9df);
                color:white;
                font-weight:700;
                font-size:14px;
                cursor:pointer;
            `
        );

        orderButton.type = "button";

        orderButton.addEventListener("click", () => {
            openOrderModal(master);
        });

        contactArea.appendChild(orderButton);

        const phone = String(master.phone || "").trim();

        if (phone) {

            const phoneLabel = createElement(
                "p",
                t("phone"),
                "color:#91a8c4;font-size:13px;margin-bottom:8px;"
            );

            const phoneText = createElement(
                "div",
                phone,
                "font-size:17px;font-weight:700;margin-bottom:14px;overflow-wrap:anywhere;"
            );

            const callButton = createElement(
                "a",
                t("call"),
                `
                    display:block;
                    box-sizing:border-box;
                    width:100%;
                    padding:14px;
                    text-align:center;
                    text-decoration:none;
                    border-radius:10px;
                    background:#16865d;
                    color:white;
                    font-weight:700;
                `
            );

            callButton.href = "tel:" + phone.replace(/[^\d+]/g, "");

            contactArea.append(phoneLabel, phoneText, callButton);

        } else {

            contactArea.appendChild(createElement(
                "p",
                t("no_phone"),
                "color:#aabbd1;"
            ));
        }

        modal.style.display = "flex";
        document.body.style.overflow = "hidden";

        loadReviews(master);
    }

    /* =====================================
       CLIENT ORDER MODAL
       Продолжение — во второй части
    ===================================== */
      /* =====================================
       CLIENT ORDER MODAL
    ===================================== */

    function createOrderModal() {

        if (document.getElementById("ustaOrderModal")) return;

        const modal = document.createElement("div");

        modal.id = "ustaOrderModal";

        modal.style.cssText = `
            position:fixed;
            inset:0;
            z-index:11000;
            display:none;
            align-items:center;
            justify-content:center;
            padding:15px;
            background:rgba(3,10,22,.92);
            overflow-y:auto;
            backdrop-filter:blur(7px);
        `;

        modal.innerHTML = `
            <div style="
                width:100%;
                max-width:540px;
                box-sizing:border-box;
                background:#101d31;
                border:1px solid #263d5d;
                border-radius:20px;
                padding:24px;
                color:#e8f1ff;
                position:relative;
                margin:auto;
                box-shadow:0 20px 70px rgba(0,0,0,.5);
                max-height:92vh;
                overflow-y:auto;
            ">

                <button id="ustaOrderClose"
                    type="button"
                    aria-label="Close"
                    style="
                        position:absolute;
                        top:12px;
                        right:16px;
                        border:0;
                        background:transparent;
                        color:#fff;
                        font-size:28px;
                        cursor:pointer;
                    ">×</button>

                <h2 id="ustaOrderTitle"
                    style="font-size:22px;margin:5px 35px 12px 0;">
                </h2>

                <div id="ustaOrderMaster"
                    style="
                        color:#69aaff;
                        font-size:14px;
                        margin-bottom:22px;
                    ">
                </div>

                <form id="ustaOrderForm">

                    <label id="ustaOrderNameLabel"></label>

                    <input name="client_name"
                        required
                        minlength="2"
                        maxlength="80"
                        autocomplete="name"
                        style="${inputStyle()}">

                    <label id="ustaOrderPhoneLabel"></label>

                    <input name="client_phone"
                        type="tel"
                        required
                        minlength="7"
                        maxlength="25"
                        autocomplete="tel"
                        placeholder="+998 90 123 45 67"
                        style="${inputStyle()}">

                    <label id="ustaOrderAddressLabel"></label>

                    <input name="address"
                        required
                        minlength="3"
                        maxlength="300"
                        style="${inputStyle()}">

                    <label id="ustaOrderDescriptionLabel"></label>

                    <textarea name="description"
                        required
                        minlength="5"
                        maxlength="1500"
                        rows="4"
                        style="${inputStyle()}resize:vertical;"></textarea>

                    <h3 id="ustaOrderMapTitle"
                        style="font-size:16px;margin:20px 0 8px;">
                    </h3>

                    <p id="ustaOrderMapHint"
                        style="
                            color:#91a8c4;
                            font-size:12px;
                            line-height:1.5;
                            margin-bottom:12px;
                        ">
                    </p>

                    <div id="ustaOrderMap"
                        style="
                            width:100%;
                            height:270px;
                            border-radius:12px;
                            overflow:hidden;
                            border:1px solid #344b69;
                            margin-bottom:18px;
                            background:#17263a;
                        ">
                    </div>

                    <p id="ustaOrderLocationStatus"
                        style="
                            color:#ffca72;
                            font-size:12px;
                            margin:0 0 14px;
                        ">
                    </p>

                    <button id="ustaOrderSubmit"
                        type="submit"
                        style="
                            width:100%;
                            padding:14px;
                            border:0;
                            border-radius:10px;
                            background:linear-gradient(135deg,#3986ff,#16b9df);
                            color:white;
                            font-size:15px;
                            font-weight:700;
                            cursor:pointer;
                        ">
                    </button>

                    <p id="ustaOrderMessage"
                        role="status"
                        style="
                            font-size:13px;
                            line-height:1.5;
                            margin-top:13px;
                        ">
                    </p>

                </form>
            </div>
        `;

        document.body.appendChild(modal);

        document.getElementById("ustaOrderClose")
            .addEventListener("click", closeOrderModal);

        modal.addEventListener("click", event => {
            if (event.target === modal) closeOrderModal();
        });

        document.getElementById("ustaOrderForm")
            .addEventListener("submit", submitPublicOrder);
    }

    /* =====================================
       ORDER LANGUAGE
    ===================================== */

    function updateOrderLanguage() {

        const modal = document.getElementById("ustaOrderModal");

        if (!modal) return;

        modal.querySelector("#ustaOrderTitle").textContent =
            t("order_title");

        modal.querySelector("#ustaOrderNameLabel").textContent =
            t("order_name");

        modal.querySelector("#ustaOrderPhoneLabel").textContent =
            t("order_phone");

        modal.querySelector("#ustaOrderAddressLabel").textContent =
            t("order_address");

        modal.querySelector("#ustaOrderDescriptionLabel").textContent =
            t("order_description");

        modal.querySelector("#ustaOrderMapTitle").textContent =
            t("order_map");

        modal.querySelector("#ustaOrderMapHint").textContent =
            t("order_map_hint");

        const submit = modal.querySelector("#ustaOrderSubmit");

        if (submit && !submit.disabled) {
            submit.textContent = t("order_submit");
        }

        const close = modal.querySelector("#ustaOrderClose");

        if (close) {
            close.setAttribute("aria-label", t("order_close"));
        }

        updateOrderLocationStatus();
    }

    function updateOrderLocationStatus() {

        const status = document.getElementById("ustaOrderLocationStatus");

        if (!status) return;

        status.textContent = orderCoordinates
            ? (currentLanguage === "uz"
                ? "✓ Joy xaritada belgilandi."
                : "✓ Место на карте отмечено.")
            : (currentLanguage === "uz"
                ? "Xaritada kerakli joyni bosing."
                : "Нажмите на карте, чтобы отметить место.");
    }

    /* =====================================
       OPEN ORDER MODAL
    ===================================== */

    function openOrderModal(master) {

        if (!master || !master.id) {
            showToast(t("order_master_error"));
            return;
        }

        selectedMasterForOrder = master;
        orderCoordinates = null;

        createOrderModal();

        closeDetailsModal();

        const modal = document.getElementById("ustaOrderModal");

        document.getElementById("ustaOrderMaster").textContent =
            t("order_select_master") + ": " + master.full_name;

        document.getElementById("ustaOrderForm").reset();

        document.getElementById("ustaOrderMessage").textContent = "";

        updateOrderLanguage();

        modal.style.display = "flex";

        document.body.style.overflow = "hidden";

        setTimeout(initializeOrderMap, 250);
    }

    /* =====================================
       INITIALIZE ORDER MAP
    ===================================== */

    function initializeOrderMap() {

        const mapElement = document.getElementById("ustaOrderMap");

        if (!mapElement || !window.L) {

            showToast(
                currentLanguage === "uz"
                    ? "Xarita yuklanmadi. Sahifani yangilang."
                    : "Карта не загрузилась. Обновите страницу."
            );

            return;
        }

        if (orderMap) {
            orderMap.remove();
            orderMap = null;
            orderMarker = null;
        }

        // Approximate Ahangaran city center.
        // This is only the initial map view, not the client's location.
        const defaultPosition = [40.906, 69.638];

        orderMap = window.L.map("ustaOrderMap").setView(
            defaultPosition,
            14
        );

        window.L.tileLayer(
            "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
            {
                maxZoom: 19,
                attribution: "&copy; OpenStreetMap"
            }
        ).addTo(orderMap);

        orderMarker = window.L.marker(
            defaultPosition,
            { draggable: true }
        ).addTo(orderMap);

        orderMarker.bindPopup(
            currentLanguage === "uz"
                ? "Buyurtma joyi"
                : "Место заказа"
        );

        // The default center is NOT accepted as the selected location.
        orderCoordinates = null;

        function updateCoordinates(latlng) {

            orderCoordinates = {
                latitude: latlng.lat,
                longitude: latlng.lng
            };

            updateOrderLocationStatus();
        }

        orderMap.on("click", event => {

            orderMarker.setLatLng(event.latlng);

            updateCoordinates(event.latlng);
        });

        orderMarker.on("dragend", () => {

            updateCoordinates(orderMarker.getLatLng());
        });

        setTimeout(() => {

            if (orderMap) {
                orderMap.invalidateSize();
            }

        }, 200);

        updateOrderLocationStatus();
    }

    /* =====================================
       CLOSE ORDER MODAL
    ===================================== */

    function closeOrderModal() {

        const modal = document.getElementById("ustaOrderModal");

        if (modal) {
            modal.style.display = "none";
        }

        if (orderMap) {

            orderMap.remove();

            orderMap = null;
            orderMarker = null;
        }

        orderCoordinates = null;
        selectedMasterForOrder = null;

        document.body.style.overflow = "";
    }

    /* =====================================
       SUBMIT PUBLIC ORDER
    ===================================== */

    async function submitPublicOrder(event) {

        event.preventDefault();

        const form = event.currentTarget;

        const message = document.getElementById("ustaOrderMessage");

        const submitButton = document.getElementById("ustaOrderSubmit");

        if (!client) {

            message.textContent = t("database_not_connected");

            return;
        }

        if (!selectedMasterForOrder) {

            message.textContent = t("order_master_error");

            return;
        }

        const formData = new FormData(form);

        const clientName = String(
            formData.get("client_name") || ""
        ).trim();

        const clientPhone = String(
            formData.get("client_phone") || ""
        ).trim();

        const address = String(
            formData.get("address") || ""
        ).trim();

        const description = String(
            formData.get("description") || ""
        ).trim();

        if (clientName.length < 2 || clientName.length > 80) {

            message.textContent = t("order_name_error");

            return;
        }

        if (clientPhone.length < 7 || clientPhone.length > 25) {

            message.textContent = t("order_phone_error");

            return;
        }

        if (address.length < 3 || address.length > 300) {

            message.textContent = t("order_address_error");

            return;
        }

        if (description.length < 5 || description.length > 1500) {

            message.textContent = t("order_description_error");

            return;
        }

        if (!orderCoordinates) {

            message.textContent = t("order_location_error");

            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = t("order_sending");

        message.textContent = "";
        message.style.color = "#aabbd1";

        try {

            const { data, error } = await client.rpc(
                "create_public_order",
                {
                    p_master_id: selectedMasterForOrder.id,
                    p_client_name: clientName,
                    p_client_phone: clientPhone,
                    p_address: address,
                    p_latitude: orderCoordinates.latitude,
                    p_longitude: orderCoordinates.longitude,
                    p_description: description
                }
            );

            if (error) throw error;

            if (!data) {
                throw new Error("Order ID was not returned.");
            }

            message.textContent = t("order_success");
            message.style.color = "#64dfaa";

            form.reset();

            submitButton.textContent =
                currentLanguage === "uz"
                    ? "Yuborildi"
                    : "Заказ отправлен";

            setTimeout(() => {

                closeOrderModal();

                showToast(t("order_success"));

            }, 2500);

        } catch (error) {

            console.error(
                "USTATOP ORDER ERROR:",
                error.message
            );

            message.textContent =
                t("order_error") + error.message;

            message.style.color = "#ff8585";

            submitButton.disabled = false;

            submitButton.textContent = t("order_submit");
        }
    }

    /* =====================================
       CLOSE MASTER DETAILS
    ===================================== */

    function closeDetailsModal() {

        const modal = document.getElementById("ustaDetailsModal");

        if (modal) modal.style.display = "none";

        document.body.style.overflow = "";
    }

    /* =====================================
       ESCAPE KEY
    ===================================== */

    document.addEventListener("keydown", event => {

        if (event.key === "Escape") {

            closeDetailsModal();

            closeRegistrationModal();

            closeOrderModal();
        }

    });

    /* =====================================
       REVIEWS — STARS
    ===================================== */

    function createStars(rating) {

        const value = Math.max(0, Math.min(5, Number(rating) || 0));

        return "★".repeat(value) + "☆".repeat(5 - value);
    }

    /* =====================================
       REVIEWS — LOAD
    ===================================== */

    async function loadReviews(master) {

        const area = document.getElementById("ustaReviewsArea");

        if (!area) return;

        area.replaceChildren();

        const heading = createElement(
            "h3",
            t("reviews"),
            "font-size:18px;margin:0 0 14px;"
        );

        area.appendChild(heading);

        if (!client || !master.id) {

            area.appendChild(createElement(
                "p",
                t("reviews_unavailable"),
                "color:#aabbd1;font-size:13px;"
            ));

            return;
        }

        area.appendChild(createElement(
            "p",
            t("loading_reviews"),
            "color:#91a8c4;font-size:13px;"
        ));

        try {

            const { data, error } = await client
                .from("master_reviews")
                .select(`
                    id,
                    reviewer_name,
                    rating,
                    comment,
                    created_at
                `)
                .eq("master_id", master.id)
                .eq("status", "approved")
                .order("created_at", { ascending: false });

            if (error) throw error;

            area.replaceChildren();

            area.appendChild(heading);

            const reviews = Array.isArray(data) ? data : [];

            const total = reviews.length;

            const average = total
                ? reviews.reduce(
                    (sum, review) => sum + Number(review.rating),
                    0
                ) / total
                : 0;

            const ratingBox = createElement("div", "", `
                display:flex;
                align-items:center;
                gap:12px;
                padding:14px;
                margin-bottom:18px;
                background:#0b1729;
                border:1px solid #24364f;
                border-radius:12px;
            `);

            const ratingNumber = createElement(
                "div",
                total ? average.toFixed(1) : "—",
                "font-size:28px;font-weight:800;color:#fff;"
            );

            const ratingInfo = createElement("div", "", `
                display:flex;
                flex-direction:column;
                gap:4px;
            `);

            const ratingStars = createElement(
                "div",
                total ? createStars(Math.round(average)) : "☆☆☆☆☆",
                "color:#ffc44d;font-size:19px;letter-spacing:2px;"
            );

            const ratingCount = createElement(
                "div",
                total
                    ? `${total} ${t("approved_reviews")}`
                    : t("no_reviews"),
                "color:#91a8c4;font-size:12px;"
            );

            ratingInfo.append(ratingStars, ratingCount);

            ratingBox.append(ratingNumber, ratingInfo);

            area.appendChild(ratingBox);

            if (total === 0) {

                area.appendChild(createElement(
                    "p",
                    t("first_review"),
                    "color:#aabbd1;font-size:13px;line-height:1.6;margin-bottom:18px;"
                ));

            } else {

                const list = createElement("div", "", `
                    display:flex;
                    flex-direction:column;
                    gap:12px;
                    margin-bottom:22px;
                `);

                reviews.forEach(review => {

                    const card = createElement("div", "", `
                        padding:14px;
                        background:#0b1729;
                        border:1px solid #24364f;
                        border-radius:12px;
                    `);

                    const top = createElement("div", "", `
                        display:flex;
                        justify-content:space-between;
                        align-items:flex-start;
                        gap:10px;
                        flex-wrap:wrap;
                        margin-bottom:7px;
                    `);

                    const reviewer = createElement(
                        "strong",
                        review.reviewer_name || t("visitor"),
                        "font-size:14px;overflow-wrap:anywhere;"
                    );

                    const stars = createElement(
                        "span",
                        createStars(review.rating),
                        "color:#ffc44d;letter-spacing:1px;font-size:14px;"
                    );

                    const comment = createElement(
                        "p",
                        review.comment || "",
                        `
                            color:#bdcce0;
                            font-size:13px;
                            line-height:1.6;
                            white-space:pre-wrap;
                            overflow-wrap:anywhere;
                            margin:8px 0;
                        `
                    );

                    const date = createElement(
                        "div",
                        formatReviewDate(review.created_at),
                        "color:#7188a5;font-size:11px;"
                    );

                    top.append(reviewer, stars);

                    card.append(top, comment, date);

                    list.appendChild(card);
                });

                area.appendChild(list);
            }

            createReviewForm(master, area);

        } catch (error) {

            console.error(
                "USTATOP LOAD REVIEWS ERROR:",
                error.message
            );

            area.replaceChildren();

            area.appendChild(heading);

            area.appendChild(createElement(
                "p",
                t("review_error"),
                "color:#ff8585;font-size:13px;"
            ));
        }
    }

    /* =====================================
       REVIEWS — FORM
    ===================================== */

    function createReviewForm(master, area) {

        const formBox = createElement("div", "", `
            padding:16px;
            background:#0b1729;
            border:1px solid #24364f;
            border-radius:13px;
        `);

        const formHeading = createElement(
            "h4",
            t("leave_review"),
            "font-size:16px;margin:0 0 14px;"
        );

        const form = document.createElement("form");

        form.id = "ustaReviewForm";

        const nameLabel = createElement(
            "label",
            t("your_name"),
            "display:block;color:#bdcce0;font-size:13px;margin-bottom:7px;"
        );

        const nameInput = document.createElement("input");

        nameInput.type = "text";
        nameInput.name = "reviewer_name";
        nameInput.required = true;
        nameInput.minLength = 2;
        nameInput.maxLength = 80;
        nameInput.placeholder = t("name_placeholder");

        nameInput.style.cssText = inputStyle();

        const ratingLabel = createElement(
            "label",
            t("master_rating"),
            "display:block;color:#bdcce0;font-size:13px;margin-bottom:7px;"
        );

        const ratingSelect = document.createElement("select");

        ratingSelect.name = "rating";
        ratingSelect.required = true;
        ratingSelect.style.cssText = inputStyle();

        const ratingOptions = [
            ["", t("choose_rating")],
            ["5", "★★★★★ — " + t("excellent")],
            ["4", "★★★★☆ — " + t("good")],
            ["3", "★★★☆☆ — " + t("normal")],
            ["2", "★★☆☆☆ — " + t("bad")],
            ["1", "★☆☆☆☆ — " + t("very_bad")]
        ];

        ratingOptions.forEach(([value, label]) => {

            const option = document.createElement("option");

            option.value = value;
            option.textContent = label;

            ratingSelect.appendChild(option);
        });

        const commentLabel = createElement(
            "label",
            t("your_comment"),
            "display:block;color:#bdcce0;font-size:13px;margin-bottom:7px;"
        );

        const commentInput = document.createElement("textarea");

        commentInput.name = "comment";
        commentInput.required = true;
        commentInput.minLength = 5;
        commentInput.maxLength = 1000;
        commentInput.rows = 4;
        commentInput.placeholder = t("comment_placeholder");

        commentInput.style.cssText =
            inputStyle() + "resize:vertical;";

        const submitButton = createElement(
            "button",
            t("send_review"),
            `
                width:100%;
                padding:13px;
                border:0;
                border-radius:9px;
                background:#3986ff;
                color:#fff;
                font-weight:700;
                font-size:14px;
                cursor:pointer;
            `
        );

        submitButton.type = "submit";

        const message = createElement(
            "p",
            "",
            "font-size:12px;line-height:1.5;margin:12px 0 0;color:#aabbd1;"
        );

        message.setAttribute("role", "status");

        const note = createElement(
            "p",
            t("review_note"),
            "color:#7188a5;font-size:11px;line-height:1.5;margin:12px 0 0;"
        );

        form.append(
            nameLabel,
            nameInput,
            ratingLabel,
            ratingSelect,
            commentLabel,
            commentInput,
            submitButton,
            message,
            note
        );

        formBox.append(formHeading, form);

        area.appendChild(formBox);

        form.addEventListener("submit", async event => {

            event.preventDefault();

            if (!client) {

                message.textContent = t("review_connection_error");

                return;
            }

            const reviewerName = nameInput.value.trim();

            const rating = Number(ratingSelect.value);

            const comment = commentInput.value.trim();

            if (
                reviewerName.length < 2 ||
                reviewerName.length > 80
            ) {

                message.textContent = t("review_name_error");

                return;
            }

            if (
                !Number.isInteger(rating) ||
                rating < 1 ||
                rating > 5
            ) {

                message.textContent = t("review_rating_error");

                return;
            }

            if (
                comment.length < 5 ||
                comment.length > 1000
            ) {

                message.textContent = t("review_comment_error");

                return;
            }

            submitButton.disabled = true;

            submitButton.textContent = t("sending");

            message.textContent = t("saving_review");

            try {

                const { error } = await client
                    .from("master_reviews")
                    .insert([{
                        master_id: master.id,
                        reviewer_name: reviewerName,
                        rating: rating,
                        comment: comment,
                        status: "pending"
                    }]);

                if (error) throw error;

                form.reset();

                message.textContent = t("review_thanks");

                message.style.color = "#64dfaa";

                submitButton.textContent = t("review_sent");

            } catch (error) {

                console.error(
                    "USTATOP SUBMIT REVIEW ERROR:",
                    error.message
                );

                message.textContent = error.message;

                message.style.color = "#ff8585";

                submitButton.disabled = false;

                submitButton.textContent = t("review_retry");
            }
        });
    }

    /* =====================================
       INPUT STYLE
    ===================================== */

    function inputStyle() {

        return `
            display:block;
            width:100%;
            box-sizing:border-box;
            padding:12px;
            border:1px solid #344b69;
            border-radius:9px;
            background:#101d31;
            color:#fff;
            font-size:14px;
            margin-bottom:14px;
        `;
    }

    /* =====================================
       CREATE MASTER CARD
    ===================================== */

    function createMasterCard(master) {

        const card = document.createElement("article");

        card.className = "master-card";

        card.dataset.category = master.category || "";

        card.style.cssText = `
            display:flex;
            flex-direction:column;
            gap:12px;
        `;

        const header = document.createElement("div");

        header.style.cssText = `
            display:flex;
            align-items:center;
            gap:13px;
        `;

        const avatar = document.createElement("div");

        avatar.textContent =
            String(master.full_name || "М")
                .trim()
                .charAt(0)
                .toUpperCase();

        avatar.style.cssText = `
            width:48px;
            height:48px;
            min-width:48px;
            display:flex;
            align-items:center;
            justify-content:center;
            border-radius:14px;
            background:linear-gradient(135deg,#3986ff,#16b9df);
            color:white;
            font-size:21px;
            font-weight:800;
        `;

        const nameBlock = document.createElement("div");

        const name = document.createElement("h3");

        name.textContent = master.full_name || t("master");

        name.style.cssText = "margin:0 0 5px;font-size:17px;";

        const verified = document.createElement("span");

        verified.textContent = t("verified");

        verified.style.cssText = "color:#42c99a;font-size:12px;";

        nameBlock.append(name, verified);

        header.append(avatar, nameBlock);

        const category = document.createElement("div");

        category.textContent = master.category || t("services");

        category.style.cssText = `
            display:inline-block;
            width:fit-content;
            padding:6px 11px;
            border-radius:20px;
            background:rgba(57,134,255,.13);
            color:#69aaff;
            font-size:13px;
        `;

        const description = document.createElement("p");

        description.textContent =
            master.description || t("no_description");

        description.style.cssText = `
            margin:0;
            color:#aabbd1;
            font-size:14px;
            line-height:1.6;
            overflow-wrap:anywhere;
        `;

        const details = document.createElement("div");

        details.style.cssText = `
            display:flex;
            flex-wrap:wrap;
            gap:12px;
            color:#9aacc3;
            font-size:13px;
        `;

        const city = document.createElement("span");

        city.textContent = "📍 " + (master.city || "Ohangaron");

        const experience = document.createElement("span");

        experience.textContent =
            t("experience") + ": " +
            (Number(master.experience) || 0) + " " + t("years");

        details.append(city, experience);

        const contactButton = document.createElement("button");

        contactButton.type = "button";

        contactButton.textContent = t("details");

        contactButton.style.cssText = `
            padding:11px 15px;
            border:0;
            border-radius:9px;
            background:#3986ff;
            color:white;
            font-weight:700;
            cursor:pointer;
        `;

        contactButton.addEventListener("click", () => {
            openDetailsModal(master);
        });

        card.append(
            header,
            category,
            description,
            details,
            contactButton
        );

        return card;
    }

    /* =====================================
       FILTER MASTERS
    ===================================== */

    function filterMasters() {

        if (!masterGrid) return;

        const query = normalize(
            searchInput ? searchInput.value : ""
        );

        const filtered = allMasters.filter(master => {

            const category = normalize(master.category);

            const matchesCategory =
                activeCategory === "all" ||
                category === normalize(activeCategory);

            const searchableText = normalize([
                master.full_name,
                master.category,
                master.description,
                master.city
            ].join(" "));

            const matchesSearch =
                !query || searchableText.includes(query);

            return matchesCategory && matchesSearch;
        });

        masterGrid.replaceChildren();

        filtered.forEach(master => {
            masterGrid.appendChild(createMasterCard(master));
        });

        if (resultsCount) {

            resultsCount.textContent =
                `${t("found")}: ${filtered.length}`;
        }

        if (emptyState) {
            emptyState.hidden = filtered.length !== 0;
        }
    }

    /* =====================================
       LOAD REAL MASTERS
    ===================================== */

    async function loadMasters() {

        if (!masterGrid) return;

        if (!client) {

            masterGrid.textContent = t("database_error");

            showToast(t("database_not_connected"));

            return;
        }

        masterGrid.textContent = t("loading");

        try {

            const { data, error } = await client
                .from("masters")
                .select(`
                    id,
                    full_name,
                    phone,
                    city,
                    category,
                    description,
                    experience,
                    created_at
                `)
                .order("created_at", { ascending: false });

            if (error) throw error;

            allMasters = Array.isArray(data) ? data : [];

            filterMasters();

            console.log(
                "USTATOP: Masters loaded:",
                allMasters.length
            );

        } catch (error) {

            console.error(
                "USTATOP LOAD MASTERS ERROR:",
                error.message
            );

            masterGrid.textContent = t("loading_error");

            showToast(t("loading_error"));
        }
    }

    /* =====================================
       SEARCH
    ===================================== */

    function performSearch() {

        activeCategory = "all";

        document.querySelectorAll(".category-card").forEach(button => {
            button.classList.remove("selected");
        });

        filterMasters();

        document.getElementById("masters")?.scrollIntoView({
            behavior: "smooth"
        });
    }

    searchBtn?.addEventListener("click", performSearch);

    searchInput?.addEventListener("keydown", event => {

        if (event.key === "Enter") {
            performSearch();
        }

    });

    searchInput?.addEventListener("input", filterMasters);

    /* =====================================
       CATEGORY BUTTONS
    ===================================== */

    document.querySelectorAll(".category-card").forEach(button => {

        button.addEventListener("click", () => {

            activeCategory = button.dataset.category || "all";

            document.querySelectorAll(".category-card").forEach(item => {
                item.classList.remove("selected");
            });

            button.classList.add("selected");

            if (searchInput) {
                searchInput.value = "";
            }

            filterMasters();

            document.getElementById("masters")?.scrollIntoView({
                behavior: "smooth"
            });
        });

    });

    /* =====================================
       RESET FILTER
    ===================================== */

    resetSearch?.addEventListener("click", () => {

        activeCategory = "all";

        if (searchInput) {
            searchInput.value = "";
        }

        document.querySelectorAll(".category-card").forEach(button => {
            button.classList.remove("selected");
        });

        filterMasters();

        showToast(t("search_reset"));
    });

    /* =====================================
       REGISTRATION MODAL
    ===================================== */

    function createRegistrationModal() {

        if (document.getElementById("ustaRegistrationModal")) return;

        const modal = document.createElement("div");

        modal.id = "ustaRegistrationModal";

        modal.style.cssText = `
            position:fixed;
            inset:0;
            z-index:9999;
            background:rgba(3,10,22,.86);
            display:none;
            align-items:center;
            justify-content:center;
            padding:18px;
            overflow-y:auto;
        `;

        modal.innerHTML = `
            <div style="
                width:100%;
                max-width:520px;
                background:#101d31;
                color:#fff;
                border:1px solid #263d5d;
                border-radius:18px;
                padding:26px;
                position:relative;
                box-shadow:0 20px 70px rgba(0,0,0,.45);
                margin:auto;
            ">

                <button id="ustaCloseModal"
                    type="button"
                    aria-label="Close"
                    style="
                        position:absolute;
                        right:17px;
                        top:14px;
                        border:0;
                        background:transparent;
                        color:#fff;
                        font-size:26px;
                        cursor:pointer;
                    ">×</button>

                <span style="
                    color:#49a5ff;
                    font-size:12px;
                    letter-spacing:2px;
                ">USTATOP COMMUNITY</span>

                <h2 data-registration-title style="margin:10px 0 6px;"></h2>

                <p data-registration-description style="
                    color:#aabbd1;
                    font-size:14px;
                    margin-bottom:22px;
                "></p>

                <form id="ustaRegistrationForm">

                    <label>${t("full_name")}</label>

                    <input name="full_name"
                        required
                        maxlength="100"
                        autocomplete="name"
                        placeholder="${t("full_name_placeholder")}"
                        style="${inputStyle()}">

                    <label style="display:block;margin-top:14px;">
                        ${t("email")}
                    </label>

                    <input name="email"
                        type="email"
                        required
                        maxlength="254"
                        autocomplete="email"
                        placeholder="example@gmail.com"
                        style="${inputStyle()}">

                    <label style="display:block;margin-top:14px;">
                        ${t("phone_number")}
                    </label>

                    <input name="phone"
                        type="tel"
                        required
                        maxlength="25"
                        autocomplete="tel"
                        placeholder="+998 90 123 45 67"
                        style="${inputStyle()}">

                    <label style="display:block;margin-top:14px;">
                        ${t("category")}
                    </label>

                    <select name="category" required style="${inputStyle()}">
                        <option value="">${t("choose_category")}</option>
                        ${categories.map(category =>
                            `<option value="${category}">${category}</option>`
                        ).join("")}
                    </select>

                    <label style="display:block;margin-top:14px;">
                        ${t("work_experience")}
                    </label>

                    <input name="experience"
                        type="number"
                        min="0"
                        max="60"
                        value="0"
                        required
                        style="${inputStyle()}">

                    <label style="display:block;margin-top:14px;">
                        ${t("service_description")}
                    </label>

                    <textarea name="description"
                        required
                        minlength="10"
                        maxlength="1000"
                        rows="4"
                        placeholder="${t("service_placeholder")}"
                        style="${inputStyle()}resize:vertical;"></textarea>

                    <label style="
                        display:flex;
                        gap:10px;
                        align-items:flex-start;
                        margin:16px 0;
                        color:#bdcce0;
                        font-size:13px;
                    ">

                        <input type="checkbox"
                            name="adult_confirmation"
                            required
                            style="margin-top:3px;">

                        <span>${t("adult_confirmation")}</span>

                    </label>

                    <button id="ustaSubmitButton"
                        type="submit"
                        style="
                            width:100%;
                            padding:14px;
                            border:0;
                            border-radius:10px;
                            background:#3986ff;
                            color:white;
                            font-size:15px;
                            font-weight:700;
                            cursor:pointer;
                        ">
                        ${t("submit_application")}
                    </button>

                    <p id="ustaFormMessage"
                        role="status"
                        style="
                            margin-top:14px;
                            font-size:13px;
                            color:#aabbd1;
                        "></p>

                </form>
            </div>
        `;

        document.body.appendChild(modal);

        document.getElementById("ustaCloseModal")
            .addEventListener("click", closeRegistrationModal);

        modal.addEventListener("click", event => {

            if (event.target === modal) {
                closeRegistrationModal();
            }

        });

        document.getElementById("ustaRegistrationForm")
            .addEventListener("submit", submitRegistration);
    }

    /* =====================================
       OPEN / CLOSE REGISTRATION
    ===================================== */

    function openRegistrationModal() {

        createRegistrationModal();

        const modal = document.getElementById("ustaRegistrationModal");

        modal.style.display = "flex";

        document.body.style.overflow = "hidden";

        updateDynamicText();
    }

    function closeRegistrationModal() {

        const modal = document.getElementById("ustaRegistrationModal");

        if (modal) {
            modal.style.display = "none";
        }

        document.body.style.overflow = "";
    }

    /* =====================================
       SUBMIT REGISTRATION
    ===================================== */

    async function submitRegistration(event) {

        event.preventDefault();

        const form = event.currentTarget;

        const message = document.getElementById("ustaFormMessage");

        const submitButton = document.getElementById("ustaSubmitButton");

        if (!client) {

            message.textContent = t("supabase_error");

            return;
        }

        const formData = new FormData(form);

        const fullName = String(
            formData.get("full_name") || ""
        ).trim();

        const email = String(
            formData.get("email") || ""
        ).trim().toLowerCase();

        const phone = String(
            formData.get("phone") || ""
        ).trim();

        const category = String(
            formData.get("category") || ""
        );

        const description = String(
            formData.get("description") || ""
        ).trim();

        const experience = Number(
            formData.get("experience")
        );

        const adultConfirmed =
            formData.get("adult_confirmation") === "on";

        if (!adultConfirmed) {

            message.textContent = t("age_error");

            return;
        }

        if (!categories.includes(category)) {

            message.textContent = t("category_error");

            return;
        }

        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailPattern.test(email)) {

            message.textContent = t("email_error");

            return;
        }

        if (
            fullName.length < 2 ||
            phone.length < 7 ||
            description.length < 10 ||
            !Number.isInteger(experience) ||
            experience < 0 ||
            experience > 60
        ) {

            message.textContent = t("fields_error");

            return;
        }

        const phoneDigits = phone.replace(/\D/g, "");

        if (
            phoneDigits.length < 9 ||
            phoneDigits.length > 15
        ) {

            message.textContent = t("phone_error");

            return;
        }

        const application = {
            full_name: fullName,
            email: email,
            phone: phone,
            city: "Ахангаран",
            category: category,
            description: description,
            experience: experience,
            status: "pending"
        };

        submitButton.disabled = true;

        submitButton.textContent = t("application_sending");

        message.textContent = t("application_waiting");

        message.style.color = "#aabbd1";

        try {

            const { error } = await client
                .from("master_applications")
                .insert([application]);

            if (error) throw error;

            message.textContent = t("application_success");

            message.style.color = "#64dfaa";

            form.reset();

            submitButton.textContent = t("application_sent");

            setTimeout(() => {

                closeRegistrationModal();

                submitButton.disabled = false;

                submitButton.textContent = t("submit_application");

            }, 2200);

        } catch (error) {

            console.error(
                "USTATOP registration error:",
                error.message
            );

            message.textContent =
                t("application_error") + error.message;

            message.style.color = "#ff7777";

            submitButton.disabled = false;

            submitButton.textContent = t("submit_application");
        }
    }

    /* =====================================
       BECOME A MASTER
    ===================================== */

    joinBtn?.addEventListener("click", openRegistrationModal);

    /* =====================================
       MOBILE MENU
    ===================================== */

    if (menuBtn && mainNav) {

        menuBtn.addEventListener("click", () => {

            const isOpen = mainNav.classList.toggle("open");

            menuBtn.setAttribute(
                "aria-expanded",
                String(isOpen)
            );

            menuBtn.textContent = isOpen ? "✕" : "☰";
        });

        mainNav.querySelectorAll("a").forEach(link => {

            link.addEventListener("click", () => {

                mainNav.classList.remove("open");

                menuBtn.setAttribute("aria-expanded", "false");

                menuBtn.textContent = "☰";
            });

        });
    }

    /* =====================================
       INITIALIZATION
    ===================================== */

    console.log(
        "%c USTATOP v1.7 ",
        "background:#3986ff;color:white;font-size:16px;font-weight:bold;padding:8px;"
    );

    applyLanguage(savedLanguage, false);

    console.log("USTATOP initialized successfully.");

    await loadMasters();

});
