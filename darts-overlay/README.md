# Darts 501 Overlay Kerfi

Fullkomið, offline darts stigatafla og OBS sendingar-overlay kerfi fyrir samkeppnisleiki í dartum. Byggt með Node.js og WebSockets fyrir rauntíma samstillingu.

## Eiginleikar

✅ **Útsendingargæði**

- 1920x1080 OBS-samhæft gagnsætt overlay
- Sjónvarps-stíll dökk stigatafla með grænu/gulu útliti
- Mjúkar CSS animations (sigur-blikk, stig uppfærslur, leikmaður-vísar)

✅ **Leikjareglur**

- Darts 501 með stillanlegum "fyrsta-til" (legs)
- 2-4 leikmanna stuðningur með lifandi nafna breytingum
- Bust greining (stig < 0 eða = 1)
- Nákvæm checkout greining með sjálfvirkri leg endurstillingu
- Sigur animation þegar leik lýkur

✅ **Gáfaðir Eiginleikar**

- **Gummi Lilla gefur góð ráð 🎯** - segir hvert á að kasta næstu pílu og af hverju, miðað við pílur eftir í umferðinni
- Lifandi stig uppfærslur í gegnum WebSocket
- Virkur leikmaður vísar með púls animation
- Afturkalla síðasta kast
- Handvirk endurstilling

✅ **Stjórnborð**

- Fljótlegir stiga takkar (0, 3, 6...180)
- Sérsniðin stiga innsláttur með lyklaborðs stuðningi
- Flýtilyklar: Tölur (innsláttur), Space (skipta), U (afturkalla), Enter (staðfesta)
- Breyta nöfnum leikmanna í rauntíma
- Breyta "fyrsta-til" gildi
- Núverandi leikjastaða sýning

✅ **100% Offline**

- Engar skýjaþjónustur
- Engin ytri API eða tengsl
- Allt keyrir á localhost
- Virkar algjörlega offline þegar ræst

## Kerfiskröfur

- **Windows 11** (virkar einnig á Windows 10, macOS, Linux)
- **Node.js** 14+ (https://nodejs.org/)
- **OBS Studio** (https://obsproject.com/) - fyrir sendingar-overlay

## Uppsetning

1. **Afþjappaðu verkefnið** á þína æskilegu staðsetningu
2. **Opnaðu Command Prompt** eða PowerShell í verkefnamöppunni
3. **Settu upp dependencies:**
   ```bash
   npm install
   ```

## Fljótleg Byrjun

### Val 1: Nota Batch File (Windows)

Einfaldlega tvísmelltu á `start.bat` - það mun:

- Ræsa WebSocket serverinn
- Opna stjórnborðið í vafranum þínum
- Sýna tengingar leiðbeiningar

### Val 2: Handvirk Ræsing

```bash
npm start
```

Þetta ræsir serverinn á `ws://127.0.0.1:8080`

## Notkun

### 1. Ræstu Serverinn

```bash
npm start
```

Þú ættir að sjá:

```
Darts Overlay Server running
  Local:    ws://127.0.0.1:8080
  Network:  ws://0.0.0.0:8080
Press Ctrl+C to stop
```

### 2. Opnaðu Stjórnborðið

Farðu á: `file:///path/to/darts-overlay/control/control.html`

Eða láttu `start.bat` opna það sjálfkrafa.

### 3. Settu upp OBS Overlay

1. Opnaðu OBS Studio
2. Í senunni þinni, bættu við **Browser** source:
   - **URL:** `file:///path/to/darts-overlay/overlay/overlay.html`
   - **Width:** 1920
   - **Height:** 1080
   - Hakaðu við "Use custom frame rate"
3. Overlay-ið er gagnsætt - lagaðu það yfir leik/straum efnið þitt
4. Byrjaðu að senda/taka upp!

## Stjórnborð Leiðarvísir

### Stiga Innsláttur

- **Fljótlegir takkar:** Smelltu fyrir algeng stig (0, 3, 6, 9... 180)
- **Handvirkur innsláttur:** Sláðu inn hvaða tölu sem er 0-180, ýttu á Enter
- **Flýtilyklar:**
  - `0`-`9`: Slá inn tölustafi
  - `Enter`: Staðfesta stig
  - `Space`: Skipta yfir á næsta leikmann
  - `U`: Afturkalla síðasta kast

### Leikmaðar Stillingar

- Breyttu nöfnum leikmanna hvenær sem er (uppfærist í rauntíma)
- Breyttu "Fyrsta Til" gildi (1-20 legs)
- Endurstilltu allan leik með staðfestingu

### Staða Sýning

Sýnir núverandi virkan leikmann, stig, legs unnið, og leikjarstöðu.


### Gumma Lilla 🎯

- **Sjálfgefið er slökkt á Gumma Lilla**. Þú þarft að haka við "Gummi Lilla gefur góð ráð 🎯" til að virkja ráðgjöf fyrir hvern nýjan leik.
- Ráð fyrir **næstu pílu**, miðað við stöðuna og hve margar pílur eru eftir í umferðinni (100 með þremur pílum er T20 D20, en með einni pílu T20 til að skilja eftir 40)
- **Útskýrir af hverju**, svo óreyndir læri: af hverju þessi tvöfaldur (D16 helmingast niður í D8, D4 …), af hverju einfaldur frekar en þrefaldur, og hvað gerist ef pílan lendir í einföldum í stað þrefalds
- Bendir á aukatilraun þegar leiðin notar færri pílur en eru eftir
- Ef ekki er hægt að klára (t.d. bogey-tölur 159, 162, 163, 165, 166, 168, 169) mælir hann með uppsetningu sem skilur eftir góðan útgang fyrir næstu umferð
- Langt frá útgangi: skora sem mest (T20)
- Fyrsta skýringin sést alltaf; „Meira“ sýnir allar
- Uppfærist eftir hverja pílu

## Leikjareglur

**Aðrir leikir** (valið undir „Leikur“ í „Nýr leikur“):
- **High Score**: flest stig eftir 7 eða 10 umferðir. Jafntefli mögulegt.
- **Around the Clock**: hitta 1, 2, 3 … 20 og svo Bull, í röð. Allir hlutar reitsins teljast (einfaldur, tvöfaldur, þrefaldur) en hoppa ekki yfir tölur; 25 og 50 teljast bæði Bull. Sá sem klárar fyrstur vinnur, og umferðin klárast sjálfkrafa þegar Bull er hitt.

- **Shanghai**: 7 umferðir (1–7) eða 20 (1–20). Í umferð N gildir bara reitur N: einfaldur = N, tvöfaldur = 2N, þrefaldur = 3N. Einfaldur, tvöfaldur og þrefaldur á skotmarkið í sömu umferð („Shanghai“) vinnur strax; annars flest stig.

- **Cricket**: tölurnar 15–20 og Bull. Einfaldur = 1 merki, tvöfaldur = 2, þrefaldur = 3; 25 = 1 merki á Bull, 50 = 2. Þrjú merki loka tölu, og merki umfram það gefa stig á meðan einhver andstæðingur hefur ekki lokað henni. Sá vinnur sem lokar öllu með jafn mörg stig eða fleiri en allir hinir. Yfirlagið sýnir merkjatöflu (/, X, Ⓧ).
- **Killer** (2+ leikmenn): hver fær sína tölu af handahófi og 3 eða 5 líf. Hittu tvöfaldan á eigin tölu til að verða killer, svo tvöfalda hinna til að taka af þeim líf. Killer sem hittir eigin tvöfaldan missir líf. Sá sem stendur einn eftir vinnur.

Gummi Lilla gefur ráð í öllum leikjunum: hvert á að kasta næstu pílu og af hverju (t.d. vörn í Cricket þegar andstæðingur skorar á opna tölu, hættulegasta skotmarkið í Killer).

„Nýr leikur“ heldur sama herbergi, svo OBS-yfirlagið fylgir nýjum leik án nýrrar slóðar.

Reglurnar eru í `shared/games.js` og þjónninn, stjórnborðið og yfirlagið nota þær allir. Yfirlagið skiptir um fyrirsögn og dálka eftir leik.

**Útgangur** (valið í „Nýr leikur“):
- **Tvöfaldur** (sjálfgefið): enda á tvöföldum reit eða Bull (50). Staðan 1 er sprenging.
- **Einfaldur**: má enda á hvaða reit sem er, líka 25 og einföldum. Staðan 1 er útgangur.
- **Master**: enda á tvöföldum, þreföldum eða Bull (50). Staðan 1 er sprenging.

Gummi Lilla, útgangsleiðin á yfirlaginu og bogey-tölurnar fylgja reglunni. Yfirlagið sýnir regluna í fyrirsögn ef hún er ekki tvöföld.

**Darts 501:**

- Leikmenn byrja með 501 stig
- Hvert kast dregur frá stigum
- Fyrsti leikmaðurinn til nákvæmlega 0 vinnur leg-ið
- Bust: Stig < 0 eða = 1 → kastið telur ekki, sitja áfram á sömu stigum
- Stig = 1 er ógilt (get ekki klárað á tvöfaldri)
- Að vinna leg krefst nákvæmrar checkout
- Eftir hvert leg sigur, endurstillast stig á 501
- Fyrsti til N legs vinnur leikinn

## Overlay Sýning

OBS overlay-ið sýnir:

- **Nöfn leikmanna** með breytanleg rauntíma nöfn
- **Núverandi stig** (stig sem eftir eru)
- **Legs unnið** fyrir hvern leikmann
- **Virkur leikmaður vísar** (púlsandi grænn punktur)
- **Gumma Lilla tillaga** (t.d., "**T20**, **T20**, **DB**" með feitletruðum tölum)
- **Sigur animation** þegar leik lýkur
- **Fyrsta-til gildi** í miðju

Litir:

- Grænn (#26d07c) - Aðal
- Gulur (#ffff00) - Áherslur/tillögur
- Dökkur bakgrunnur - Sjónvarps-stíll

## Skráarskipan

```
darts-overlay/
├─ server/
│  ├─ server.js              # WebSocket server
│  ├─ gameLogic.js            # Leikjareglu útfærsla
│  ├─ messageHandlers.js      # WebSocket skilaboða handlers
│  ├─ websocketDispatcher.js  # Message routing
│  └─ __tests__/              # Server testar
├─ overlay/
│  ├─ overlay.html            # OBS browser source
│  ├─ overlay.css             # Sjónvarps-stíll hönnun + animations
│  ├─ overlay.js              # WebSocket client
│  └─ __tests__/              # Overlay testar
├─ control/
│  ├─ control.html            # Stiga innsláttur UI
│  ├─ control.css             # Nútímalegur dökkur þema
│  ├─ control.js              # Leikja stjórnar rökfræði
│  ├─ checkoutAdvice.js       # Gummi Lilla: ráð og útskýringar
│  ├─ gameState.js            # Staða stjórnun
│  ├─ handlers.js             # Event handlers
│  ├─ ui.js                   # UI uppfærslur
│  └─ __tests__/              # Control testar
├─ package.json               # Dependencies
├─ jest.config.js             # Test stillingar
├─ start.bat                  # Windows launcher
└─ README.md                  # Þessi skrá
```

## Lyklaborðs Flýtilyklar (Stjórnborð)

| Lykill            | Aðgerð                    |
| ----------------- | ------------------------- |
| `0`-`9` + `Enter` | Slá inn sérsniðin stig    |
| `Space`           | Skipta um virkan leikmann |
| `U`               | Afturkalla síðasta kast   |
| `Enter`           | Staðfesta stig            |

## WebSocket API

Serverinn samskiptar í gegnum WebSocket á port 8080.

### Client → Server Skilaboð

**Bæta við Stigum**

```json
{
  "type": "score",
  "playerIndex": 0,
  "value": 60,
  "darts": 3
}
```

**Skipta um Leikmann**

```json
{ "type": "switchPlayer" }
```

**Afturkalla Síðustu Aðgerð**

```json
{ "type": "undo" }
```

**Endurstilla Leik**

```json
{ "type": "resetGame" }
```

**Uppfæra Nafn Leikmanns**

```json
{
  "type": "updateName",
  "playerIndex": 0,
  "name": "Jón Jónsson"
}
```

**Uppfæra Fyrsta-Til**

```json
{
  "type": "updateFirstTo",
  "value": 5
}
```

**Uppfæra Leiktegund**

```json
{
  "type": "updateGameType",
  "value": "501"
}
```

### Server → Client Skilaboð

**Staða Uppfærsla**

```json
{
  "type": "stateUpdate",
  "data": {
    "players": [
      {
        "name": "Leikmaður 1",
        "score": 441,
        "legs": 1,
        "isActive": true,
        "totalScored": 60,
        "dartsThrown": 3,
        "average": 60.0
      },
      {
        "name": "Leikmaður 2",
        "score": 501,
        "legs": 0,
        "isActive": false,
        "totalScored": 0,
        "dartsThrown": 0,
        "average": 0
      }
    ],
    "firstTo": 3,
    "gameType": "501",
    "gameOver": false,
    "winner": null,
    "history": []
  }
}
```

## Bilanaleit

**S: Overlay er autt í OBS**

- Gakktu úr skugga um að serverinn sé að keyra: `npm start`
- Athugaðu browser console í OBS (hægri-smelltu á source → Interact)
- Staðfestu að URL sé rétt
- Reyndu að opna overlay.html í venjulegum vafra fyrst

**S: Stjórnborð tengist ekki**

- Ræstu serverinn fyrst: `npm start`
- Athugaðu að port 8080 sé ekki í notkun
- Reyndu að opna DevTools console (F12) til að sjá tengingar villur

**S: Stig uppfærast ekki**

- Endurnýjaðu bæði stjórnborð og OBS source
- Endurræstu serverinn

**S: "Port already in use" villa**

- Annað forrit er að nota port 8080
- Breyttu PORT í server/server.js í eitthvað annað (t.d., 8081)

**S: Gumma Lilla sýnir ekki ráð**

- Gakktu úr skugga um að checkbox sé hakað við í "Nýr Leikur" modal
- Endurnýjaðu síðuna og byrjaðu nýjan leik
- Athugaðu browser console fyrir villur

## Afkasta Athugasemdir

- Keyrir á 60fps hæfni með mjúkum WebSocket uppfærslum
- Lágmarks CPU/GPU notkun (CSS animations eingöngu, engin video encoding)
- ~100KB heildar gögn fyrir allar eignir
- Virkar á venjulegum Windows 11 fartölvu vélbúnaði

## Sérsníða

### Breyta Server Port

Breyttu `server/server.js`:

```javascript
const PORT = 8080; // Breyttu þessu
```

Uppfærðu síðan WebSocket URLs í:

- `overlay/overlay.js`
- `control/control.js`

### Breyta Overlay Litum

Breyttu `overlay/overlay.css` - leitaðu að litum gildum:

- `#26d07c` = Grænn (aðal litur)
- `#ffff00` = Gulur (áherslur)
- Aðlagaðu eftir þörfum

### Breyta Gumma Lilla Ráðum

Leiðirnar eru reiknaðar í `shared/checkout.js` (ein útgangsvél fyrir stjórnborð, yfirlag og þjón). Þar er hægt að breyta því hvaða tvöfalda er best að enda á (`DOUBLE_COST`) og hversu mikið aukapíla eða þrefaldur kostar. Textinn sem Gummi Lilla segir er í `control/checkoutAdvice.js`.

### Aðlaga Overlay Stærð

OBS browser source stillingar - breyttu Width/Height

## Testar

Verkefnið inniheldur ítarlega test suite með 128+ testum:

```bash
# Keyra alla testa
npm test

# Keyra ákveðið test
npm test -- checkoutAdvice.test.js

# Keyra testa með coverage
npm test -- --coverage
```

**Test þekja:**

- ✅ **gameLogic.test.js** - Leikjareglur og rökfræði
- ✅ **messageHandlers.test.js** - Skilaboða handlers
- ✅ **websocketDispatcher.test.js** - Message routing
- ✅ **integration.test.js** - Heildstæðir leikja testar
- ✅ **checkoutAdvice.test.js** - Gumma Lilla (18 testar)
  - Öll gildi 2-170
  - Edge cases og bogey numbers
  - Data structure validation
- ✅ **ui.test.js** - UI aðgerðir
- ✅ **handlers.test.js** - Event handlers
- ✅ **rules.test.js** - Leikjareglur edge cases

## Leyfi

MIT License - Notaðu frjálslega fyrir persónuleg og viðskiptaverkefni

## Stuðningur

Fyrir vandamál eða spurningar:

1. Athugaðu Bilanaleit hlutann hér að ofan
2. Skoðaðu README og skjöl
3. Athugaðu browser console (F12) fyrir villur
4. Endurræstu serverinn og endurnýjaðu síður
5. Keyrðu testa: `npm test`

## Þróunar Saga

Þetta verkefni hefur gengið í gegnum margar endurbætur:

- **Phase 1**: Grunnatriði (stigatafla, leikjareglur)
- **Phase 2**: WebSocket samskipti og rauntíma uppfærslur
- **Phase 3**: Stjórnborðs UI og flýtilyklar
- **Phase 4**: Integration testar og kerfisuppfærsla
- **Phase 5**: Gumma Lilla checkout advice kerfi 🎯

---

**Njóttu þess að nota darts overlay-ið! 🎯**

_Gert með ❤️ fyrir darts aðdáendur_
