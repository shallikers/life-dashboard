# Life Dashboard

For people living abroad. It counts everyone's days in each country, warns before visa dates, and can keep a budget.

Open it at https://shallikers.github.io/life-dashboard/

- Everything you type stays on your device, unless you connect a Google Sheet of your own.
- With a sheet, your devices match, and people you share the sheet with can use it too. The app can only open the sheet you choose.
- It counts days and money. It does not give visa, tax or financial advice.

`src` is the source, `docs` is the built app. Build with `npm run build`, test with `npm test`.

`garmin/` is an optional script for the Google Sheet. It reads your own steps, runs, swims, sleep and heart rate with a Garmin personal key, which stays in the script's private properties.
