// The 15 village stories. Reading one earns a pilske.
// Each has a place (metres from the tower: x = east, z = south), the text in Sambèks and in Dutch, and where it comes from.
// Is something wrong? Correct it here, in both languages.
'use strict';
const STORIES = [
  { // Source: nl.wikipedia.org/wiki/Sambeek
    x: -124.4, z: -428.6, br: ['Zandbeek', 'In 1294 schreve ze de naom van dit durp vur ’t irst op: Zannebeke. Da komt van Zandbeek. Op z’n Brabants zegge we now gewoon Sambèk.'],
    nl: ['Zandbeek', 'In 1294 werd de naam van dit dorp voor het eerst opgeschreven: Zannebeke. Dat komt van Zandbeek. Op zijn Brabants zeggen we nu gewoon Sambèk.'] },
  { // Sources: visitbrabant.com (St. John's Tower), nl.wikipedia.org/wiki/Sambeek
    x: 54, z: 29, br: ['Den toren blef staon', 'Irst bouwde ze 46 jaor aon den toren, van 1486 af. In 1944 blieze de Duitsers de kerk op. Den toren wouwe ze ok hebbe, mar die blef staon. De kerk van 1953 is now ’t gemeenschapshuis, den Duvelshof.'],
    nl: ['De toren bleef staan', 'Vanaf 1486 werd er 46 jaar aan de toren gebouwd. In 1944 bliezen de Duitsers de kerk op. De toren moest er ook aan, maar die bleef staan. De kerk uit 1953 is nu het gemeenschapshuis, de Duvelshof.'] },
  { // Source: nl.wikipedia.org/wiki/Sambeek
    x: 77.4, z: 78, br: ['’t Klooster', 'In 1874 kwame hier de irste zusters Redemptoristinne. Ze leefde streng, achter de muur, en kwame haost nooit buite. De leste ginge pas in 1993 weg, nor Boxmeer.'],
    nl: ['Het klooster', 'In 1874 kwamen hier de eerste zusters Redemptoristinnen. Ze leefden streng, achter de muur, en kwamen bijna nooit buiten. De laatsten vertrokken pas in 1993, naar Boxmeer.'] },
  { // Sources: dbnl.org (Monumenten in Nederland, Noord-Brabant), nl.wikipedia.org/wiki/Sambeek
    x: 96.3, z: 109.2, br: ['’t Aauw raodhuis', 'Van 1817 tot 1942 was Sambèk ’n eige gemeente. ’t Raodhuis kwam rond 1930 aon de Grotestraot. De veldwachter wônde d’r onder, in ’t souterrain.'],
    nl: ['Het oude raadhuis', 'Van 1817 tot 1942 was Sambeek een eigen gemeente. Het raadhuis kwam rond 1930 aan de Grotestraat. De veldwachter woonde eronder, in het souterrain.'] },
  { // Source: list of national monuments in Sambeek, no. 10050
    x: -195.1, z: 6, br: ['De witte boerderij', 'Aon de Zandsteeg stí ’n witte langgevelboerderij uit de 17e of 18e eeuw. Wônhuis en stal zitte aon één lange kant, onder één dak. ’t Is ’n rijksmonument.'],
    nl: ['De witte boerderij', 'Aan de Zandsteeg staat een witte langgevelboerderij uit de 17e of 18e eeuw. Woonhuis en stal zitten aan één lange kant, onder één dak. Het is een rijksmonument.'] },
  { // Source: dbnl.org (Monumenten in Nederland, Noord-Brabant)
    x: -154, z: 296.5, br: ['De iezere kruuskes', 'Op ’t kerkhof hierachter staon dertig kruuskes van gietiezer, van zo’n honderd jaor aaud. Doe mar efkes stil aon.'],
    nl: ['De ijzeren kruisjes', 'Op het kerkhof hierachter staan dertig kruisjes van gietijzer, van zo’n honderd jaar oud. Doe maar even rustig aan.'] },
  { // Source: nl.wikipedia.org/wiki/Hatendonk
    x: 674.8, z: 344.3, br: ['Kasteel Hatendonk', 'Hier stond ’n kasteel van de heren van Cuijk. Ge ziet d’r niks mir van. In 1541 zôn d’r al 7200 stene verkocht zien vur ’t kasteel van Boxmeer. In 1969 vonde ze de fundamente truug.'],
    nl: ['Kasteel Hatendonk', 'Hier stond een kasteel van de heren van Cuijk. Je ziet er niets meer van. In 1541 zouden er al 7200 stenen verkocht zijn voor het kasteel van Boxmeer. In 1969 werden de fundamenten teruggevonden.'] },
  { // Source: list of national monuments in Sambeek, no. 45283
    x: 396.9, z: 413.8, br: ['De Romeine', 'Onder de grond lee hier ’n grafveld uit den tijd van de Romeine. Toen woonde hier dus al minse, meer as duuzend jaor vur den toren.'],
    nl: ['De Romeinen', 'Onder de grond ligt hier een grafveld uit de tijd van de Romeinen. Toen woonden hier dus al mensen, meer dan duizend jaar vóór de toren.'] },
  { // Source: Sambeeks Heem, Duvelsklökske 50 (2011)
    x: 186, z: 232.9, br: ['De Stip', 'Bert Stiphout, zoon van ’nen timmerman, bouwde dit café en ging d’r zelf in wône. Now is ’t dicht. Mar in dit spul nie: gao d’r in en gif ’n pilske uit.'],
    nl: ['De Stip', 'Bert Stiphout, zoon van een timmerman, bouwde dit café en ging er zelf in wonen. Nu is het dicht. Maar in dit spel niet: ga naar binnen en geef een pilsje uit.'] },
  { // Sources: nl.wikipedia.org/wiki/Sambeek, omroepbrabant.nl
    x: 83.3, z: 10.4, br: ['Knoepersriek', 'Mi carnaval hiet Sambèk Knoepersriek. De Knoepers zien d’r al sinds 1959. En op carnavalszondag race ze hier mi bedde dur de straot.'],
    nl: ['Knoepersriek', 'Met carnaval heet Sambeek Knoepersriek. De Knoepers bestaan al sinds 1959. En op carnavalszondag racen ze hier met bedden door de straat.'] },
  { // Source: immaterieelerfgoed.nl/nl/metworstrennenboxmeer
    x: 495, z: 690, br: ['De Metworst', 'Wijerop lee ’t Vortums Veld. Op carnavalsmondag racet de vrijgezelle jeugd van Boxmeer d’r te pèrd. De winner krigt zeve el worst (bekant vijf meter), twee brôde, ’ne halve verkeskop en twee vate bier.'],
    nl: ['De Metworst', 'Verderop ligt het Vortums Veld. Op carnavalsmaandag racen vrijgezellen uit Boxmeer er te paard. De winnaar krijgt zeven el worst (bijna vijf meter), twee broden, een halve varkenskop en twee vaten bier.'] },
  { // Source: nl.wikipedia.org/wiki/Sambeek. The exact house is not known to us.
    x: 517.1, z: 336.1, br: ['Muziek in Sambèk', 'In Sambèk was ’n soort commune vol muzikante. Minse die later Doe Maar begonne, ware d’r dik te vinde. In welk huus? Vraog ’t mar ’s in ’t durp.'],
    nl: ['Muziek in Sambeek', 'In Sambeek was een soort commune vol muzikanten. Latere leden van Doe Maar waren er vaak te vinden. In welk huis? Vraag het maar eens in het dorp.'] },
  { // Source: Sambeeks Heem, Duvelsklökske 50 (2011)
    x: -320.8, z: -661.6, br: ['Villa Nia Domo', 'Aannemer Johan Stiphout bouwde in 1932 villa Nia Domo aon de Grotestraot. Da’s Esperanto vur “Ons Huis”. In 1989 kwam de KRO d’r filme vur de serie De Brug.'],
    nl: ['Villa Nia Domo', 'Aannemer Johan Stiphout bouwde in 1932 villa Nia Domo aan de Grotestraat. Dat is Esperanto voor “Ons Huis”. In 1989 kwam de KRO er filmen voor de serie De Brug.'] },
  { // Source: nl.wikipedia.org/wiki/Radiobos
    x: -566.8, z: 240.8, br: ['Radio Sambeek', 'Die kant op, bij Stevensbeek, stond in 1919 Radio Sambeek: zeve maste van 61 meter hoog. Daor lusterde ze nor Bandoeng, hillemaol in Indië.'],
    nl: ['Radio Sambeek', 'Die kant op, bij Stevensbeek, stond in 1919 Radio Sambeek: zeven masten van 61 meter hoog. Daar luisterden ze naar Bandoeng, helemaal in Indië.'] },
  { // Source: visitbrabant.com (The Butterfly Chapel)
    x: 1729.5, z: 543.4, br: ['De Vlinderkapel', 'Dit kapelleke bouwde drie manne mi drie verschillende gelove same. In de achtermuur zitte gaotjes, dan kunne de biste d’r in wône.'],
    nl: ['De Vlinderkapel', 'Dit kapelletje bouwden drie mannen met drie verschillende geloven samen. In de achtermuur zitten gaatjes, zodat insecten er kunnen nestelen.'] }
];
