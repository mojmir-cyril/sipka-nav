# Šipka — Celoobrazovková pěší navigace přes QR kód

Statická mobilní webová aplikace pro **GitHub Pages** (`https://mojmir-cyril.github.io/sipka-nav/`), která po naskenování QR kódu okamžitě zobrazí velkou celoobrazovkovou šipku vedoucí po předem vybrané pěší trase až k cíli **Pancakes House (Táborská 4566/79, 615 00 Brno)** — bez zobrazení mapy nebo prozrazení cíle předem.

Po dosažení cíle se spustí celoobrazovková oslava s palačinkami, lívanci a vaflemi přelévanými tekoucím sirupem, barevnými bonbónky a třpytkovými ohňostroji.

## Odkazy na GitHub Pages

- **Plánovač pěší trasy a generátor QR kódu:** `https://mojmir-cyril.github.io/sipka-nav/setup.html`
- **Celoobrazovková šipka (cíl QR kódu):** `https://mojmir-cyril.github.io/sipka-nav/`

## Jak připravit trasu a QR kód

1. Otevřete `setup.html`.
2. Klikněte do mapy na výchozí bod (nebo vyhledejte adresu startu či použijte tlačítko **Moje poloha**). Dalšími kliky můžete přidat průchozí body.
3. Vyberte jednu z nabídnutých pěších tras (výpočet přes FOSSGIS OpenStreetMap Foot Router / OSRM) nebo přepněte na **Vlastní body ručně**.
4. Stáhněte vygenerovaný **QR kód (PNG / SVG)** nebo vytiskněte spoiler-free QR kartu. Zvolená trasa je přímo zakódována v URL fragmentu (`#r=...`).
5. Vyzkoušejte trasu nanečisto tlačítkem **Otestovat v simulátoru** (`?sim=1`) nebo si rovnou prohlédněte finální oslavu (**Náhled finální animace**, `?demo=arrival`).

## Testy

```bash
node --test tests/geo.test.mjs
```
