# Жылдам: как подключить

1. **Supabase.** Создайте проект → SQL Editor → вставьте `supabase/schema.sql` → Run.
2. **Ключи.** Project Settings → API: URL и anon key впишите в `public/config.js`. service_role туда НЕ вставлять.
3. **Vercel.** Залейте папку на GitHub → Vercel → Add New Project → Deploy. Переменные окружения: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BOT_TOKEN`, `WEBHOOK_SECRET` (длинная случайная строка из букв и цифр). После добавления сделайте Redeploy.
4. **Supabase → Authentication → URL Configuration:** Site URL = адрес сайта на Vercel.
5. **Google.** В Google Cloud Console создайте OAuth Client (Web). Redirect URI возьмите в Supabase → Authentication → Providers → Google, туда же вставьте Client ID и Secret.
6. **Бот.** Создайте в @BotFather, имя впишите в `config.js`. Откройте один раз:
   `https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<сайт>/api/telegram&secret_token=<WEBHOOK_SECRET>`
7. **Уведомления.** Supabase → Database → Webhooks: таблица `orders`, события Insert и Update, POST на `https://<сайт>/api/telegram`, заголовок `x-db-secret: <WEBHOOK_SECRET>`.
8. **Первый админ.** Зарегистрируйтесь на сайте, затем в SQL Editor:
   `update profiles set role='admin' where id=(select id from auth.users where email='ваш@email');`
   Остальные роли назначаются в админ-панели.

## Проверка
Гость видит меню → клиент заказывает → заведение: Принять, Начать готовить, Готово → курьер: Взять, Забрал, Доставлено.
