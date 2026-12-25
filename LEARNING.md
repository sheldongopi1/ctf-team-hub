# Leerlogboek

## Stap 1: Event board (23 december 2026)

- Ik heb per CTF-event een bord gebouwd met vier kolommen (open, bezig, vast, opgelost), en per challenge de categorie, punten, wie eraan werkt en de bestede uren.
- De bordregels staan op één plek in de backend (`Challenge.apply`), bijvoorbeeld dat een opgeloste challenge een eigenaar nodig heeft. Daardoor kan ik ze testen zonder Spring en geldt voor elke client dezelfde regel.
- De data staat in het geheugen achter één klasse (`EventStore`). Dat is de kleinste oplossing die schrijven mogelijk maakt, en later kan ik alleen die klasse vervangen door een database.
- De kaart toont pas een nieuwe waarde als de server die heeft geaccepteerd. Zo laat het scherm nooit iets zien dat niet is opgeslagen.
- Volgende keer start ik de backend eerst en wacht ik tot die klaar is. Bij het uitproberen bleef de pagina op "Loading" staan, en daardoor heb ik alsnog een duidelijke foutmelding toegevoegd.

## Stap 2: Capaciteit (23 december 2026)

- Ik heb per speler en voor het team een overzicht gebouwd van beschikbare uren, bestede uren, nog geplande uren en resterende uren, met een waarschuwing bij overbelasting.
- De berekening staat alleen in de backend (`CapacityService`). Het scherm vraagt de cijfers na elke wijziging opnieuw op, zodat het bord en straks de assistent altijd hetzelfde antwoord geven.
- Iemand is overbelast als het geplande werk niet meer past in de uren die over zijn. Alleen de schatting vergelijken met de beschikbare uren zou iemand missen die al bijna al zijn uren heeft gebruikt.
- De waarschuwing bestaat uit tekst, een symbool en een rand, en de balk gebruikt een streeppatroon. Zo hangt de betekenis niet alleen van kleur af.
- Volgende keer zou ik uren per speler bijhouden en niet per challenge. Nu verhuizen de bestede uren mee als ik een challenge aan iemand anders geef, en dat klopt niet helemaal.

## Stap 3: Voortgang in de tijd (23 december 2026)

- Ik heb een burn-up grafiek gebouwd die laat zien hoeveel punten er op elk moment zijn opgelost, met een stippellijn voor het totaal dat te halen is. Je kunt het hele event of één categorie kiezen.
- De backend maakt de reeks (`ProgressService`): één meetpunt per heel uur en één op dit moment. Daardoor zie je een nieuwe oplossing direct en loopt de lijn nooit de toekomst in.
- De grafiek is zelf getekende SVG zonder bibliotheek. Voor één lijn is dat genoeg, en ik heb geleerd hoe schalen, assen en een viewBox werken.
- De grafiek heeft een tabel met dezelfde cijfers en je kunt met de pijltjestoetsen een moment aflezen. Zo werkt hij ook zonder muis en met een schermlezer.
- Volgende keer zou ik de tijd als invoer aan de berekening blijven meegeven, zoals nu. Dat maakte de tests eenvoudig, want ik kon elk tijdstip nabootsen zonder te wachten.

## Stap 4: AI-assistent (23 december 2026)

- Ik heb een chatpaneel gebouwd dat vragen over het event beantwoordt. Achter één `Assistant` interface zitten twee adapters: een gratis regelgebaseerde en een optionele met een lokaal model via Ollama.
- Beide adapters krijgen data alleen via drie leesfuncties (`getChallenges`, `getCapacity`, `getProgress`). Er bestaat geen schrijffunctie, dus een model kan nooit iets aanpassen, ook niet als iemand het daartoe probeert te verleiden.
- De leeslaag houdt zelf bij welke functies zijn aangeroepen. Daardoor is "gebaseerd op" in het scherm een feit en geen bewering van het model.
- Als Ollama niet draait, antwoordt de regelgebaseerde adapter en staat dat erbij. De gebruiker krijgt dus altijd een antwoord en ziet waar het vandaan komt.
- Volgende keer zou ik eerder testen met een nepserver, zoals ik hier voor Ollama deed. Zo kon ik de adapter bouwen en testen zonder dat het echte programma was geïnstalleerd.

## Stap 5: AI-evalset (23 december 2026)

- Ik heb 22 vaste vragen gemaakt met de feiten die in een goed antwoord moeten staan, en een script dat per vraag geslaagd of gezakt meldt.
- De test kijkt naar feiten en niet naar de precieze zin. Daardoor werkt dezelfde set voor de regelgebaseerde adapter en voor een taalmodel dat elke keer anders formuleert.
- Een feit telt alleen als heel woord of heel getal. Anders zou "6" ook gevonden worden in "36" en slaagt een fout antwoord per ongeluk.
- De data is bevroren op één moment met een vaste klok, dus het goede antwoord verandert nooit. De regelgebaseerde adapter moet in CI slagen, Ollama draai ik met de hand omdat een model niet elke keer hetzelfde zegt.
- Volgende keer schrijf ik de evalvragen voordat ik de assistent bouw. Dan weet ik vooraf welke vragen hij moet kunnen en bouw ik niets wat niemand vraagt.

## Stap 6: Visuele afwerking (23 december 2026)

- Ik heb een donker thema gebouwd met een vaste kleur per categorie, een animatie bij een opgeloste challenge, confetti bij first blood en sneltoetsen voor het bord.
- Alle kleuren staan als variabelen op één plek. Het contrast heb ik uitgerekend in plaats van geschat, en de categorie staat altijd ook als tekst op de kaart, zodat niemand op kleur alleen hoeft te vertrouwen.
- Een viering wordt ook uitgesproken voor schermlezers, en wie in zijn systeem minder beweging heeft gevraagd krijgt geen animatie.
- Sneltoetsen doen niets terwijl je typt en je kunt ze uitzetten. Losse lettertoetsen kunnen anders mensen met spraakbesturing in de weg zitten.
- Volgende keer kijk ik eerder naar een echte schermafbeelding. De lijn in de grafiek was onzichtbaar door een kleurvariabele op de verkeerde plek, en dat zag geen enkele test maar ik wel meteen in beeld.

## Extra: eigen illustraties (23 december 2026)

- Ik heb negen eigen plaatjes toegevoegd: een icoon per categorie, een first-blood figuurtje, een logo en een illustratie voor een lege kolom.
- De plaatjes zijn alleen versiering. Ze hebben een lege alt-tekst en de categorie staat nog steeds als tekst op de kaart, zodat een schermlezer niets dubbel voorleest en niemand informatie mist.
- De bestanden staan in `frontend/public/art` met vaste namen. De kaart bouwt de bestandsnaam uit de categorie, dus voor een nieuw icoon hoef ik alleen het bestand te vervangen.
- Volgende keer spreek ik vooraf de bestandsnamen, maten en achtergrondkleur af, zoals nu. Daardoor pasten de plaatjes in één keer en hoefde ik niets bij te snijden.

## Extra: spelelementen (23 december 2026)

- Ik heb een spellaag gebouwd: XP en levels per speler, een ranglijst, vier badges en teammijlpalen op 25, 50, 75 en 100 procent van de punten.
- Alles wordt uitgerekend uit het bord en er wordt niets extra opgeslagen. Daardoor kan de ranglijst nooit afwijken van de challenges, en heb ik geen nieuwe database nodig.
- Gelogde uren geven geen XP, want dan beloon je het invullen van grote getallen. De teammijlpaal krijgt de grootste animatie, zodat samenwerken belangrijker voelt dan de persoonlijke ranglijst.
- De frontend vergelijkt de stand voor en na een wijziging en viert alleen winst. De animaties zijn alleen CSS en staan uit als iemand minder beweging wil.
- Volgende keer bewaar ik de geschiedenis van statuswijzigingen. Dan kan ik ook badges geven voor het loskrijgen van een vastgelopen challenge, en hoeft de Speedrunner badge niet te vertrouwen op zelf ingevulde uren.

## Ronde twee: telefoon en automatisch verversen (23 december 2026)

- Ik heb de pagina op telefoonbreedte gebruikt en gezien dat hij zijwaarts scrolde. De oorzaak was een vaste minimumbreedte in het raster; met `min(100%, 380px)` krimpt het mee.
- Op een aanraakscherm zijn knoppen en velden nu minstens 44 px hoog. Dat regel ik met `pointer: coarse`, zodat de desktop compact blijft.
- Het bord ververst elke tien seconden zelf. Het slaat over als het tabblad verborgen is of als iemand in een veld typt, zodat een invoer nooit wordt overschreven.
- Omdat de frontend al de stand voor en na vergelijkt, krijgt een solve van een teamgenoot nu vanzelf dezelfde viering. Dat kostte geen extra code.
- Volgende keer test ik vanaf het begin op telefoonbreedte, in plaats van achteraf.

## Ronde twee: beheermodus (23 december 2026)

- Ik heb een beheermodus gebouwd: challenges toevoegen, wijzigen en verwijderen, en de beschikbare uren per speler instellen.
- Het is een schakelaar in de pagina en geen beveiliging, want er zijn geen accounts. Dat staat in het paneel en in de README, zodat niemand denkt dat het veilig is op een openbare server.
- De backend is gebouwd door een aparte bouwer in een eigen worktree, terwijl ik de frontend deed. Dat kon tegelijk omdat we vooraf de vier endpoints hadden afgesproken en geen bestanden deelden.
- Ik heb het werk van de bouwer zelf gecontroleerd: de diff gelezen en de tests opnieuw gedraaid, voordat ik het overnam.
- Volgende keer controleer ik eerst vanaf welke commit een worktree start. Deze begon op main in plaats van op mijn branch, en `git add -A` nam de worktree-map bijna mee in een commit.

## Ronde twee: activiteitenlog (23 december 2026)

- De hub onthoudt nu wat er op het bord gebeurt: wie iets oploste, vastliep of weer loskreeg, en wanneer. Dat staat in een paneel Activity, nieuwste bovenaan.
- Het log wordt op één plek gevuld, in de store, door de challenge voor en na een wijziging te vergelijken. Daardoor kan geen enkele route een wijziging doen zonder dat hij in het log komt.
- Met het log kon ik de badge Unstuck maken, voor wie een vastgelopen challenge weer in beweging krijgt. Dat beloont helpen in plaats van alleen punten pakken.
- Ik heb Speedrunner niet op kloktijd gebaseerd. Kloktijd is geen werktijd, want een kaart kan een nacht op bezig blijven staan.
- Volgende keer bouw ik het log vanaf het begin in. Nu heeft de demodata alleen regels voor wat al opgelost was, en geen geschiedenis van daarvoor.

## Ronde twee: filter en aftelklok (23 december 2026)

- Boven het bord staat nu een filter: zoeken op naam, een categorie kiezen, en alleen mijn eigen challenges tonen. Naast de datums staat hoeveel tijd het event nog heeft.
- De filterregels staan in één pure functie, `matches`. Daardoor kon ik ze testen zonder een component op te bouwen, en gebruikt het bord precies dezelfde regels.
- De teamscore en de panelen gaan over het hele event en veranderen niet mee met het filter. Anders zou een filter de cijfers van het team vertekenen.
- Ik heb deze twee onderdelen als losse bestanden gebouwd terwijl een bouwer aan de backend werkte, en ze pas daarna in de pagina gezet. Zo zaten we elkaar niet in de weg.
- Volgende keer bewaar ik het filter misschien in de URL, zodat je een gefilterd bord kunt delen.

## Ronde twee: bord bovenaan en zichtbare foutmelding (23 december 2026)

- Door de app zelf te gebruiken zag ik twee problemen: een geweigerde wijziging gaf een melding bovenaan de pagina die je onderaan niet zag, en het bord stond onder vijf panelen.
- De melding blijft nu bovenaan het scherm plakken tijdens het scrollen en heeft een knop om hem weg te halen. Het bord staat direct onder de kop, de panelen volgen daarna.
- Geen enkele test had dit gevonden, want de tests kijken naar de inhoud en niet naar wat op het scherm in beeld is. Daarom hoort gebruiken in de browser bij klaar.
- Volgende keer bepaal ik de volgorde van de pagina vooraf op een telefoon, omdat daar de afstand tussen onderdelen het grootst is.

## Ronde twee: event toevoegen en lege toestanden (23 december 2026)

- Een beheerder kan nu een event toevoegen met een naam, een begin en een eind. De pagina springt meteen naar het nieuwe event.
- De regels tussen de velden, zoals dat het eind na het begin moet liggen, staan in de backend. De frontend toont alleen de reden die de server teruggeeft, zodat de regel op één plek staat.
- Het activiteitenlog bewaart nu per event de laatste 200 regels. Eerst deelden alle events één limiet, waardoor een druk event de regels van een ander kon wegdrukken.
- Een leeg event liet zien wat ik nog niet had bedacht: mijlpalen op nul punten en een lege grafiek. De grafiek zegt nu dat er nog niets te tonen is.
- Volgende keer test ik elke nieuwe functie ook met lege gegevens, niet alleen met de demodata.

## Ronde twee: notities per challenge (23 december 2026)

- Op elke kaart kan het team nu een notitie zetten: wat er geprobeerd is en waar de bestanden staan. De notitie wordt bewaard zodra je het veld verlaat.
- De notities staan in een eigen lijst naast de challenges, niet als veld in de challenge zelf. Een notitie hoort niet bij de regels van het bord, en zo hoefde ik de bestaande code en tests niet aan te passen.
- Een kaart met een notitie zegt dat in woorden, "1 note", zodat het niet alleen van kleur afhangt.
- Zonder accounts heeft een notitie geen schrijver, en als twee mensen tegelijk dezelfde notitie bewerken wint de laatste. Voor een klein team is dat goed genoeg.
- Volgende keer denk ik bij elk nieuw gegeven eerst na of het bij een bestaand model hoort of er los naast kan staan.

## Controle van Docker, CI en Ollama (23 december 2026)

- Ik heb de jar gebouwd zoals de Dockerfile dat doet, met de frontend erin, en hem los gestart. De pagina, de plaatjes, de API en de assistent werken dan vanaf één adres.
- De stappen van de CI heb ik met de hand gedraaid. Het echte Docker image, de CI op GitHub en Ollama met een echt model kon ik niet controleren, omdat daarvoor een download of een push nodig is.
- Ik heb opgeschreven wat wel en niet gecontroleerd is, zodat "niet getest" niet op "werkt" lijkt.
- Volgende keer controleer ik zulke onderdelen meteen bij het bouwen, niet aan het eind.

## Ronde twee: licht thema, en een event wijzigen of verwijderen (23 december 2026)

- Het lichte thema kostte weinig werk, omdat elke kleur in de app al een variabele was. Alleen de waarden van die variabelen wisselen.
- De kleuren heb ik niet op het oog gekozen. Het contrast is uitgerekend en de categoriekleuren zijn met een script gecontroleerd op kleurenblindheid.
- Een beheerder kan een event nu hernoemen, de periode aanpassen en het verwijderen. Het laatste event blijft altijd staan, omdat de pagina er één nodig heeft.
- Door het zelf te gebruiken zag ik dat het formulier na het toevoegen gevuld bleef. Nu wordt het leeg na een geslaagde toevoeging, en bij een weigering blijft staan wat je typte.
- Volgende keer bedenk ik bij elk formulier vooraf wat er na een geslaagde en na een geweigerde actie met de invoer gebeurt.

## Ronde twee: de stand bewaren en laden (23 december 2026)

- Een beheerder kan de hele stand als één JSON-bestand bewaren en later weer laden. Zo overleeft het werk een herstart zonder database.
- Het laden is alles of niets: de backend controleert eerst het hele bestand en past daarna pas iets aan. Een geweigerd bestand verandert dus niets.
- De tellers voor nieuwe id's gaan verder boven de geladen id's, zodat een nieuwe challenge nooit het id van een oude krijgt.
- Ik heb het getest door te bewaren, een challenge te verwijderen en het bestand te laden. Daarna was de stand precies gelijk aan het bestand.
- Volgende keer spreek ik bij twee bouwers die tegelijk werken eerst het contract tussen hun delen af, zoals hier. Daardoor pasten backend en frontend in één keer.

## Docker image gecontroleerd (23 december 2026)

- Het image is gebouwd uit de Dockerfile en gestart. De pagina, de plaatjes, de API en de assistent werken vanaf één poort, en het proces draait als gewone gebruiker.
- Eerder had ik alleen de jar los getest. Dat zei niets over de basis-images en de gebruiker in de container, dus het echte image bouwen was nodig.
- Volgende keer bouw ik het image meteen na elke wijziging aan de Dockerfile.

## De CI-stappen op Linux gedraaid (23 december 2026)

- Zonder te pushen heb ik de stappen van de CI in Linux-containers gedraaid, op een schone kopie van de laatste commit. Backend en frontend slagen daar allebei.
- De eerste keer vond de frontend geen tests. Dat lag niet aan de code maar aan de gedeelde Windows-map in de container. Met de bestanden in de container zelf slaagden alle 93 tests.
- Een fout in de testopstelling lijkt dus op een fout in het project. Ik heb eerst uitgezocht welke van de twee het was voordat ik iets aanpaste.
- Volgende keer kopieer ik de code meteen in de container in plaats van een Windows-map te delen.

## Wat misging met Ollama in Docker (23 december 2026)

- Ik wilde Ollama met een echt model testen via een container. De schijf C: was al bijna vol en de download maakte hem helemaal vol. Ik heb de download, de container en Docker gestopt.
- Ik had vooraf niet gekeken hoeveel ruimte er vrij was. Bij Docker zie je dat niet vanzelf, omdat alles in één groot schijfbestand terechtkomt.
- Volgende keer controleer ik de vrije ruimte voordat ik iets groots download, en ik vraag het eerst als het om meer dan een paar honderd megabyte gaat.

## Nalopen van de code van vandaag (24 december 2026)

- Bij het nalezen van het laden van een bestand vond ik een gat: een regel in het logboek zonder tijd liet het laden halverwege stoppen, nadat de oude stand al was gewist.
- Het laden controleert nu eerst of elk onderdeel zijn verplichte velden heeft. Pas daarna wordt er iets vervangen, zodat alles of niets echt klopt.
- Een bestaande test verwachtte dat de oudere meldingen eerst komen. Ik heb mijn controle daarom na die meldingen gezet en de test niet aangepast.
- Volgende keer schrijf ik bij alles of niets meteen een test met kapotte invoer voor elk onderdeel.

## "I am" na het laden van een bestand (24 december 2026)

- Na het laden van een bestand kon de onthouden naam bij "I am" naar een speler wijzen die niet meer bestaat. De keuzelijst toonde dan "Not set", terwijl "Only mine" en de sneltoetsen de oude naam nog gebruikten.
- De pagina wist de onthouden naam nu zodra de spelerslijst hem niet meer bevat.
- Volgende keer loop ik bij het vervangen van gegevens na welke onthouden keuzes daarnaar verwijzen.

## Sneltoetsvenster boven de foutmelding (24 december 2026)

- De foutmelding die bovenaan blijft plakken lag over het venster met sneltoetsen heen. Het venster en de donkere laag erachter liggen nu boven de melding en de meldingen van de spellaag.
- Een test ziet dit niet, want het gaat om wat boven wat ligt op het scherm. Ik vond het door het venster te openen terwijl er een foutmelding stond.
- Volgende keer leg ik bij elk nieuw onderdeel dat blijft plakken meteen vast op welke laag het hoort.

## Ollama met een echt model (24 december 2026)

- De koppeling met Ollama werkt: de hub stuurt de gegevens, toont het antwoord met de naam van het model erbij, en valt terug op de vaste regels als het model te traag is of niet draait.
- Het kleine model gaf wel foute antwoorden. Het zei dat niemand tijd over had, terwijl drie spelers dat wel hebben. De tests met een nagemaakte server hadden dat nooit kunnen laten zien.
- Daarom is het goed dat de assistent met vaste regels de standaard is, en dat de pagina toont welk onderdeel het antwoord gaf.
- Volgende keer test ik een taalmodel met dezelfde vragenlijst als de vaste regels, zodat ik in een getal kan zeggen hoe goed het is.

## Sorteren op het bord, en een regel die ik niet heb overgenomen (24 december 2026)

- De kaarten in een kolom kunnen nu op punten of op punten per geschat uur. De sortering staat los van het filter, zodat de bestaande code en tests van het filter gelijk bleven.
- Een bouwer maakte de regel dat de periode van een event alle solves moet bevatten. Twee bestaande tests gingen daardoor stuk, en er bleek een gat in te zitten: een challenge kan na het einde worden opgelost.
- Ik heb die regel niet overgenomen. Een regel die meer problemen maakt dan hij oplost is niet klein, ook al was de code kort.
- Volgende keer denk ik de randgevallen van een nieuwe regel eerst uit voordat ik hem laat bouwen.

## Samenvatting van een afgelopen event (24 december 2026)

- Als een event voorbij is, toont de pagina een samenvatting: punten, opgeloste challenges, een regel per categorie en per speler de uren tegenover de schatting.
- De cijfers worden in de browser geteld uit de challenges die al geladen zijn. Daardoor was er geen nieuw eindpunt in de backend nodig.
- Het tellen zit in een losse functie zonder scherm. Die kon ik testen met een paar challenges, ook met een leeg event en een event zonder solves.
- Volgende keer kijk ik bij een nieuw overzicht eerst of de gegevens er al zijn, voordat ik de backend uitbreid.

## De vragenlijst tegen een echt taalmodel (24 december 2026)

- Ik heb de 29 testvragen van de assistent tegen het kleine model van Ollama gedraaid. Het model haalde 2 van de 29, de assistent met vaste regels haalt 29 van de 29.
- Twaalf vragen duurden langer dan de limiet van twee minuten, vijftien antwoorden waren fout. De vragenlijst telt een antwoord van de terugvaloptie terecht niet mee voor het model.
- De schakelaar om de vragenlijst tegen Ollama te draaien had ik al in een eerdere stap gebouwd. Ik hoefde nu niets te bouwen, alleen te meten.
- Het is één meting met het kleinste model zonder grafische kaart. Volgende keer draai ik hem een paar keer en ook met een groter model, voordat ik er een conclusie aan hang.

## CI op GitHub (24 december 2026)

- Na de push draaide de CI op GitHub voor het eerst, en beide onderdelen slaagden: backend en frontend.
- Dat het in één keer goed ging komt doordat ik dezelfde stappen eerst in Linux-containers had gedraaid. Daar had een fout zich al laten zien.
- Volgende keer draai ik de stappen van de CI lokaal voordat ik om een push vraag, zoals nu.

## Ronde drie: notities voor de assistent, een standbestand en een timer (24 december 2026)

- De assistent kan nu antwoorden over notities en over hoe het event ging. Het standbestand bewaart alles over een herstart heen, en een timer op de kaart telt de gewerkte uren bij.
- Het standbestand gebruikt het opslaan en laden dat er al was. Daardoor was er geen database nodig en staat het standaard uit.
- Bij het nakijken vond ik twee dingen die een gebruiker gegevens konden kosten: een kapot bestand werd bij de eerste wijziging overschreven, en bij oplossen ging de lopende tijd verloren. Beide heb ik aangepast met een test erbij.
- Volgende keer vraag ik in de opdracht aan een bouwer al wat er gebeurt met gegevens als iets misgaat, in plaats van het achteraf te ontdekken.

## Ronde vier: aandachtspaneel, foutmeldingen en de samenvatting als bestand (24 december 2026)

- Er is een paneel dat zegt wat nu aandacht nodig heeft, elk fout verzoek krijgt een duidelijke zin terug, en de samenvatting van een afgelopen event is te downloaden als Markdown.
- De regels voor het aandachtspaneel staan in de backend in een functie zonder Spring. Daardoor zijn ze te testen met een vaste tijd.
- De foutafhandeling staat nu in één klasse voor alle controllers. Eerst gaf alleen één controller een nette melding en de rest een lege.
- Een bouwer meldde zelf een gat dat buiten zijn bestanden lag: de sneltoets voor opgelost sloeg de timer over. Dat heb ik daarna opgelost door de regel op één plek te zetten.
- Volgende keer zet ik een regel die op twee plekken nodig is meteen in een losse functie, in plaats van in het onderdeel waar ik hem het eerst nodig had.

## Ronde vijf: strenge invoer, een pagina die zichzelf herstelt en het assistentpaneel (24 december 2026)

- De backend weigert nu slordige JSON en een geladen stand met onmogelijke waarden. De pagina toont een offline-balk als de backend weg is en herstelt vanzelf. Het assistentpaneel bewaart zijn log en heeft meer voorbeeldvragen.
- De controle van een geladen stand gebruikt dezelfde regels als de gewone verzoeken. Daardoor kan er geen verschil ontstaan tussen wat het formulier weigert en wat een bestand mag bevatten.
- De offline-balk werkte in de tests maar niet in de browser. De ontwikkelserver geeft namelijk 502 terug in plaats van geen antwoord. Dat zag ik pas toen ik de backend echt uitzette.
- Volgende keer zet ik bij zo'n onderdeel de backend al tijdens het bouwen een keer echt uit, in plaats van alleen op de nagebootste fout in de test te vertrouwen.

## Ronde zes: een voorstel, een voorspelling en notities met een naam (24 december 2026)

- De hub stelt nu voor wie welke open challenge oppakt, de grafiek voorspelt waar het team uitkomt, en een notitie laat zien wie hem het laatst wijzigde.
- Het voorstel rekent met vrije uren: wat iemand nog over heeft min het werk dat al op zijn naam staat. Mijn eerste opdracht vergat dat laatste, en de bouwer zag dat je iemand zo kon overbelasten.
- De gegevens over notities staan in een extra, optioneel veld in het standbestand. Daardoor laadt een ouder bestand nog gewoon en hoefde het versienummer niet omhoog.
- Volgende keer reken ik een regel eerst met de hand door op de demodata voordat ik hem in een opdracht zet. Dan had ik de fout zelf gezien.

## Ronde zeven: inklapbare panelen, een voller logboek en Docker met een volume (24 december 2026)

- De panelen onder het bord zijn in te klappen en hebben een sprongbalk. Het logboek toont nu ook notities en het weghalen van een toewijzing. De assistent kent het voorstel en de aandachtslijst. Het Docker image bewaart zijn gegevens in een volume.
- Bij Docker leek het standbestand eerst niet te werken. De oorzaak zat niet in de app maar in mijn opdracht: Git Bash had het pad /data omgezet naar een Windows-pad. Het logboek van de container liet dat in één regel zien.
- Voor de inklapbare panelen moest één bestaande test anders kijken, omdat er nu een sectie om het paneel heen zit. De test controleert nog steeds hetzelfde, en ik heb de wijziging apart vastgelegd.
- Volgende keer lees ik bij een onverwachte uitkomst eerst het logboek, voordat ik in de code ga zoeken.

## Ronde acht: mijn werk, meerdere challenges tegelijk en ongedaan maken (24 december 2026)

- Ik heb een paneel Mijn werk gebouwd, een formulier om een lijst challenges in één keer toe te voegen, en een balk om de laatste wijziging op een kaart terug te draaien.
- Het toevoegen van een lijst is alles of niets. De server controleert eerst elke regel en noemt het regelnummer bij een fout, zodat er nooit een halve lijst op het bord staat.
- Ongedaan maken bewaart de vier waarden van voor de wijziging en stuurt die terug via dezelfde weg als een gewone wijziging. Zo kloppen de uren en het voorstel daarna vanzelf weer.
- Drie bouwers werkten tegelijk in hetzelfde bestand. Dat ging goed omdat elke opdracht zei hoe klein de wijziging daar moest blijven. Volgende keer laat ik zo'n gedeeld bestand door één bouwer doen.

## Ronde negen: panelen die zelf zeggen dat ze niet laden, een rijkere samenvatting en een beter filter (24 december 2026)

- Een paneel dat niet laadt toont nu zelf een melding met een knop om het opnieuw te proberen. De samenvatting vergelijkt schattingen met de echte uren. Het bordfilter kan op speler filteren en blijft bewaard.
- Eerst liet één mislukt verzoek een melding bovenaan zien alsof de hele backend weg was. Nu houdt de pagina per paneel bij of het laden mislukte, zodat de rest gewoon blijft werken.
- In de browser heb ik de fout nagebootst door één verzoek naar een adres te sturen dat niet bestaat. Zo zag ik de melding, de oude cijfers bij een mislukte verversing en het herstel.
- Volgende keer bedenk ik de foutmeldingen tegelijk met het paneel, in plaats van ze er later bij te bouwen.

## Ronde tien: vastgezet bericht, een kaart Aan de slag en vragen over één speler (24 december 2026)

- Een admin kan nu één bericht voor het team vastzetten. Een nieuwe bezoeker ziet een korte kaart met stappen. De assistent beantwoordt vragen over één speler en over schattingen.
- Het vastgezette bericht zit als optioneel veld in het standbestand. Daardoor laden oude bestanden nog gewoon, zonder dat het versienummer omhoog moest.
- Een nieuw verzoek bij het laden van de pagina liet veel strenge paginatests struikelen. De gezamenlijke opzet van die tests beantwoordt dat ene verzoek nu, en nieuwe tests controleren het echte verzoek apart.
- Bij de assistent heb ik eerst laten uitzoeken welke vragen vandaag al goed gaan. Zo kwamen er alleen regels bij waar het antwoord fout of vaag was.
- Volgende keer bedenk ik vooraf wat een extra verzoek bij het laden betekent voor de bestaande tests.

## Ronde elf: de assistent weet wie vraagt, opslag die mag falen en een link per challenge (24 december 2026)

- De assistent krijgt nu de naam uit Ik ben mee en kan vragen in de ik-vorm beantwoorden. De pagina blijft werken als de browser niets mag opslaan. Een challenge kan een link naar de opdracht hebben.
- Een linkveld is een bekende plek om een script binnen te smokkelen. Daarom controleert de server het adres op één plek, en kijkt de kaart nog een keer voordat de link getoond wordt.
- Bij het nalezen vond ik dat een adres met een gebruikersdeel werd toegelaten. Zo'n adres lijkt naar de ene site te gaan en opent de andere, dus dat wordt nu geweigerd.
- Voor de opslag is er één kleine hulpfunctie gekomen die nooit een fout doorgeeft. Sleutels en formaat zijn gelijk gebleven, zodat niemand zijn instellingen kwijt is.
- Volgende keer zet ik zo'n hulpfunctie er meteen bij de eerste opslag in, in plaats van achteraf alle plekken na te lopen.

## Ronde twaalf: een muurweergave, zichtbare waarschuwingen en een nieuwe README (24 december 2026)

- Er is een muurweergave voor een tweede scherm, waarschuwingen zijn nu ook te zien en niet alleen te horen, en de README is opnieuw geschreven vanuit de code.
- De muurweergave is een eigen startpunt dat in main.ts gekozen wordt aan de hand van het adres. Daardoor hoefde de gewone pagina niet te veranderen en konden twee bouwers tegelijk werken.
- De README was elf rondes lang regel voor regel bijgewerkt en klopte op één punt niet meer. Opnieuw schrijven vanuit de code vond die fout en nog vier kleine dingen in de code zelf.
- Volgende keer laat ik de README na elke paar rondes tegen de code controleren, in plaats van één keer aan het eind.

## Ronde dertien: beveiligingsheaders, grenzen op invoer en toegankelijkheid (24 december 2026)

- De backend stuurt nu beveiligingsheaders mee en elke invoer heeft een grens. De hele pagina is nagelopen op toegankelijkheid en op veel plekken hersteld.
- Het beleid voor scripts had eerst een hash nodig voor één stukje script dat de build zelf toevoegt. Ik heb dat stukje uitgezet in de build, zodat het beleid simpel blijft en niet stil kapot gaat bij een update.
- Zo'n beleid werkt alleen in het Docker image, niet op de ontwikkelserver. Daarom heb ik het image gebouwd en de pagina daar in de browser bekeken.
- Bij toegankelijkheid kan lezen van de code veel vinden, maar niet alles. Contrast en wat een schermlezer echt voorleest heb ik niet kunnen controleren, en dat staat er eerlijk bij.
- Volgende keer zet ik de headers er vanaf het begin in, dan valt meteen op wat de pagina nodig heeft.

## Ronde veertien: timers op de server, rooktest en write-ups (24 december 2026)

- Lopende timers staan nu op de server, zodat het hele team ziet wie waaraan werkt. Er is een rooktest die een draaiende hub van buitenaf controleert, de activiteit laat zien wat nieuw is sinds je vorige bezoek, en de samenvatting kan een opzet voor write-ups downloaden.
- De server bewaart alleen wie de timer startte en wanneer. Het optellen van de uren blijft in de pagina, zodat de bestaande regels voor afronden en de vraag bij acht uur niet opnieuw gebouwd hoefden te worden.
- De rooktest werkt in een eigen event en ruimt dat weer op, ook als hij wordt afgebroken. Daardoor kan hij veilig draaien tegen een hub die in gebruik is.
- De rooktest vond meteen iets: een oude gebouwde pagina in de buildmap van de backend. Dat had geen enkele unittest kunnen zien.
- Notities in de write-up staan als citaatblok, zodat tekst van een gebruiker de opbouw van het bestand niet kan breken.
- Volgende keer zet ik gedeelde gegevens vanaf het begin op de server. De timer eerst in de browser bouwen en later verhuizen kostte een hele set tests.

## Ronde vijftien: de timer overal bekend (24 december 2026)

- De assistent, de aandachtslijst en de muurweergave kennen nu de lopende timers. Oplossen telt de tijd van de timer die de server teruggeeft, en de pagina opent op het event dat nu loopt.
- De fout met dubbel getelde uren kwam doordat de pagina rekende met een kopie van tien seconden oud. De oplossing is eerst de server vragen en pas daarna rekenen.
- De assistent valt terug op wie aan iets is toegewezen als er geen timer loopt. Zo krijgt een team dat geen timers gebruikt toch een bruikbaar antwoord.
- De muurweergave heb ik gemeten op 1280 bij 720 met zes timers en een lange vastgezette melding. Schatten uit de stijlregels was niet genoeg om het zeker te weten.
- Volgende keer bedenk ik bij een nieuw gegeven meteen wie het allemaal moet lezen, in plaats van dat een ronde later te ontdekken.

## Ronde zestien: veilig bewaren, lege toestanden en de timer af (24 december 2026)

- Het statusbestand wordt nu echt naar schijf geschreven en de vorige versie blijft als reservekopie staan. Elk paneel zegt in één zin wat er ontbreekt, en de timer raakt geen tijd meer kwijt als opslaan mislukt.
- Een reservekopie van één generatie is genoeg: het gaat erom dat één mislukte schrijfactie nooit beide bestanden kan raken.
- Een kapot bestand bij het starten wordt met rust gelaten en opslaan staat dan uit. Zo kan de hub nooit demodata over het werk van het team schrijven.
- De controle van de panelen vond de fout op de kaart niet, omdat de kaart buiten de opdracht viel. Ik vond hem pas door zelf een lange naam in te voeren op telefoonbreedte.
- Volgende keer test ik lange namen en lege lijsten op het moment dat ik een scherm bouw, niet zestien rondes later.

## Ronde zeventien: spelers beheren en zien of er bewaard wordt (24 december 2026)

- Een admin kan nu spelers toevoegen, hernoemen en verwijderen. De pagina waarschuwt iedereen als wijzigingen niet naar schijf gaan.
- De naam van een speler is overal de verwijzing. Daarom doet hernoemen alles in één stap binnen het slot van de opslag, en bewijst een test dat de cijfers per speler daarna gelijk zijn.
- Een verwijderde speler blijft als naam staan op wat al opgelost is. Anders zou de teamscore veranderen of de geschiedenis niet meer kloppen.
- Mijn opdracht zei dat er niets nieuws in het statusbestand mocht komen. Dat bleek niet te kunnen, en de bouwer legde uit waarom. Dat was beter dan mijn regel volgen en een bestand maken dat niet meer laadt.
- Volgende keer geef ik elk ding een eigen nummer als verwijzing in plaats van de naam. Dan is hernoemen één regel.

## Ronde achttien: een ander laten nakijken (24 december 2026)

- Een onafhankelijke review van de nieuwste backendcode vond vijf echte fouten en herstelde ze. De README is regel voor regel naast de code gelegd, en andere tabbladen volgen nu wijzigingen in spelers.
- De ergste fout zat op de grens tussen twee regels: het laden staat een nummer toe dat de hub daarna zelf niet meer mag uitdelen. Geen van beide regels was op zichzelf fout.
- De reviewer kreeg van mij geen lijst met vermoedens, alleen de code en de soorten fouten. Daardoor zocht hij zelf, in plaats van mijn idee te bevestigen.
- Duizenden willekeurige reeksen handelingen, met na elke stap opslaan en opnieuw laden, vinden fouten die ik met de hand niet bedenk.
- Volgende keer plan ik zo'n review na elke drie rondes in, niet pas na vier rondes bouwen.

## Ronde negentien: de pagina als één programma lezen (24 december 2026)

- Een review van de hele pagina vond achttien fouten in hoe onderdelen op elkaar ingrijpen, en elke kaart heeft nu een eigen geschiedenis.
- Elke functie was los getest en werkte. De fouten zaten ertussen: twee snelle wijzigingen op één kaart, of een verversing die een oud antwoord over een nieuwe opslag heen zet.
- Opslaan per kaart gaat nu in een rij, zodat de tweede wijziging voortbouwt op het antwoord van de eerste.
- De testrunner gaf één keer groen op oude code uit zijn cache. Een groene test bewijst alleen iets als ik zeker weet welke code er draaide.
- Volgende keer stuur ik per veld alleen de waarde die veranderd is naar de server. Alles meesturen is de bron van de meeste van deze fouten.

## Ronde twintig: alleen sturen wat veranderd is (24 december 2026)

- Een kaart opslaan stuurt nu alleen het veld dat ik veranderde. De assistent kan vertellen wat er gebeurd is, en de testcache staat uit.
- Zolang elke opslag alle velden meestuurde, won altijd de pagina die het laatst opsloeg, ook voor velden die zij niet had aangeraakt. Met losse velden beslist de server op de actuele kaart.
- Tijd van een timer stuur ik als "tel dit erbij op" in plaats van een nieuw totaal. Dan kan een oud totaal het werk van een teamgenoot niet meer wissen.
- De testcache keek alleen naar het testbestand, niet naar de code die getest werd. Ik heb zelf een bestand stukgemaakt om te zien dat de tests nu wel rood worden.
- Volgende keer bewijs ik bij een nieuwe testopzet meteen dat een kapotte regel een rode test geeft, voordat ik op groen vertrouw.

## Ronde eenentwintig: wie deed wat (24 december 2026)

- Het logboek onthoudt nu wie een wijziging deed, een open pagina volgt de lijst met events, en een review van de losse onderdelen herstelde veertien fouten.
- De naam reist mee in een header en de server negeert hem als hij niet klopt. Zo kan een verkeerde naam nooit een opslag laten mislukken. Het is een etiket en geen login, en dat staat er ook zo.
- Het formulier voor een challenge toonde soms de waarde van de vorige challenge. Een veld dat zijn eigen kopie bijhoudt moet opnieuw beginnen als het onderwerp wisselt, ook als de nieuwe waarde toevallig gelijk is aan de oude.
- Een verwijderd event gaf elke tien seconden de melding dat de backend weg was. De echte oorzaak tonen is beter dan een algemene foutmelding.
- Volgende keer laat ik een review meteen na het bouwen van een onderdeel doen, niet twintig rondes later.

## Ronde tweeëntwintig: eerst kijken of het kan gebeuren (25 december 2026)

- Een tweede review van de backend vond een fout waardoor de hub zijn eigen bestand weigerde, de muurweergave past nu bij een vol bord, en een mislukte notitie blijft bewaard.
- Min nul is voor Java een ander getal dan nul. De opslag liet het door en de controle bij het laden keurde het af. Twee regels die elk kloppen kunnen samen toch fout zijn.
- Ik liet een scherm bouwen voor een hub zonder events. Daarna bleek dat de backend het laatste event niet laat verwijderen. Dat scherm is dus onbereikbaar.
- De muurweergave rekent in code uit hoeveel kaarten passen, met dezelfde maten als de opmaak. Dat werkt, maar de twee moeten samen veranderen.
- Volgende keer controleer ik eerst in de browser of een toestand echt kan ontstaan, voordat ik er werk voor uitzet.

## Ronde drieëntwintig: één stap in plaats van twee (25 december 2026)

- Een timer stoppen is nu één verzoek waarin de server de timer weghaalt en de tijd bijtelt. Het kleurcontrast is gemeten met een script, en vijf kleine fouten zijn hersteld.
- Twee verzoeken na elkaar kunnen halverwege misgaan. Dan is de tijd kwijt of telt hij dubbel. Eén stap op de server kan dat niet.
- Een herhaald verzoek doet nu niets meer, omdat de timer al weg is. Zo is opnieuw proberen altijd veilig.
- Contrast is uit te rekenen. Het script vond vijf paren die ik met het oog niet had gezien, vooral tekst die de browser zelf kleurt.
- Volgende keer ontwerp ik een handeling die twee dingen wijzigt meteen als één verzoek.

## Ronde vierentwintig: een vol bord en bewerken zonder overschrijven (25 december 2026)

- Bewerken van een challenge of event stuurt alleen de gewijzigde velden, het vastgezette bericht controleert of er intussen een nieuwer is, en compacte kaarten maken een bord met vijftig challenges bruikbaar.
- Voor losse velden werkt samenvoegen: ieder zijn eigen veld. Voor één tekst zoals het vastgezette bericht werkt dat niet. Daar is een controle op "wat zag jij het laatst" beter.
- Het bord was ontworpen met twaalf kaarten. Pas met vijftig zag ik dat je duizenden pixels moest scrollen. Testdata op echte grootte had dat eerder laten zien.
- Twee tests gebruikten een voorbeeld dat door de nieuwe functie niet meer klopte. De regel die ze testen is gelijk gebleven, maar ik meld het wel aan de eigenaar.
- Volgende keer vul ik de demo meteen ook met een groot event, zodat elke ronde tegen een vol bord wordt bekeken.

## Ronde vijfentwintig: echte grootte en een tweede blik (25 december 2026)

- Ik heb een script gemaakt dat een draaiende hub vult met een event van 54 challenges, de timers van een verwijderde speler tellen nu mee, en een tweede review van de pagina vond acht fouten in hoe de functies samenwerken.
- Het script was alleen tegen een nagemaakte server gedraaid en ging bij de eerste echte run stuk: een antwoord zonder regeleinde plakte twee id's aan elkaar. Een nagemaakte server bewijst de vorm van je verzoeken, niet het gedrag van de echte.
- Elke functie was los getest en werkte. De fouten zaten ertussen: een sneltoets die de focus terugpakt terwijl je al ergens anders typt. Daarom leest iemand de hele pagina opnieuw als er veel is bijgekomen.
- Een bestand overslaan als er niets is veranderd klinkt simpel, maar "niets veranderd" moet je dan wel overal waar maken, tot en met een tijdstempel die anders toch verspringt.
- Volgende keer laat ik een script altijd een keer echt draaien voordat ik het aanneem, ook als de bouwer geen server mag starten.

## Ronde zesentwintig: gebruiken op echte grootte levert werk op (25 december 2026)

- Het smoke-script controleert nu ook de endpoints van de laatste rondes, een derde review van de backend vond twee fouten, het voorgestelde plan klapt lange lijsten in, en een challenge die een teamgenoot verwijdert verdwijnt meteen met een duidelijke melding.
- De lange lijst in het plan vond ik niet door code te lezen maar door het grote event te openen en te kijken waar de pagina lang werd. Meten per paneel wees het in een minuut aan.
- Een wijziging die uit twee delen bestaat schreef het bestand twee keer, waardoor de reservekopie een halve wijziging bevatte. Opslaan hoort één keer te gebeuren, aan het eind van de hele wijziging.
- Een bouwer ging één bestand buiten zijn lijst omdat de fout daar zat. Dat was een goede keuze, en hij meldde het zelf, zodat ik het kon beoordelen.
- Volgende keer schrijf ik bij een taak op welke teksten door tests vastliggen, zodat een bouwer niet halverwege ontdekt dat een punt niet kan.

## Ronde zevenentwintig: de assistent en mijn eigen woorden nagekeken (25 december 2026)

- De assistent houdt lange lijsten nu op tien regels, een review met ongeveer vijfhonderd formuleringen heeft verkeerde antwoorden hersteld, en een review van de wijzigingen van vandaag vond nog acht fouten in de pagina.
- Regels op trefwoorden gaan mis zodra een challenge zelf zo'n woord in de naam heeft. De oplossing was de naam eerst afdekken en dan pas naar trefwoorden zoeken.
- Ik schreef steeds "lint is schoon", maar dat commando controleert alleen de opmaak. Ik had moeten kijken wat het commando doet voordat ik de naam overnam in mijn verslag.
- Een wijziging in het lastigste bestand laat ik voortaan altijd door een tweede lezer nakijken, ook als alle tests slagen. Dat leverde vandaag twee keer acht fouten op.
- Volgende keer test ik een vraag aan de assistent met het echte veld uit de code. Mijn eigen proef gebruikte een verkeerde veldnaam en leek daardoor een fout te tonen die er niet was.

## Rondes achtentwintig en negenentwintig: een nieuwe functie op een vast contract (25 december 2026)

- Een challenge kan nu de gevonden flag bewaren, met een kopieerknop en een regel in de write-up. De assistent kent "vandaag" en "gisteren" en heeft een knop om een ingekorte lijst volledig te tonen.
- Backend en pagina zijn tegelijk gebouwd door twee bouwers tegen één geschreven afspraak over het veld en het verzoek. Toen de backend klaar was heb ik de drie aanvullingen doorgegeven aan de andere bouwer. Dat paste zonder conflict.
- De flag mag niet op een gedeeld scherm komen. Daarom krijgt de assistent hem niet eens te zien, en een test vangt het echte verzoek aan het taalmodel af om dat te bewijzen. Niet tonen is zwakker dan niet meegeven.
- Door de knop zelf te gebruiken zag ik twee knoppen met dezelfde tekst die iets anders deden. Dat zie je niet in een test, alleen op het scherm.
- Volgende keer leg ik bij een nieuw veld meteen vast wat er met half getypte tekst gebeurt als de kaart verspringt, want dat is nu een bekende beperking.

## Ronde dertig: de nieuwe functie laten nakijken (25 december 2026)

- Een review van de flag vond geen lek, wel dat een half getypte flag verdween als de kaart van kolom wisselde. Dat is hersteld op dezelfde manier als bij notities.
- De gewone volgorde van werken is: op Solved zetten en dan de flag typen. Juist die volgorde ging mis, omdat de kaart tijdens het typen opnieuw werd opgebouwd. Een test per veld los vindt zoiets niet.
- Een veld dat door code wordt gevuld geeft geen wijzig-signaal als je het verlaat. De tekst zou dan opgeslagen lijken zonder dat hij is opgeslagen. Daarom slaat de kaart in dat geval zelf op bij verlaten of Enter.
- In de echte browser heb ik gezien dat tekst, focus en cursor blijven staan en dat er pas na Enter één keer wordt opgeslagen.
- Volgende keer neem ik "wat gebeurt er als de kaart verspringt terwijl je typt" op in de opdracht voor elk nieuw invoerveld.

## Ronde eenendertig: niet stil overschrijven (25 december 2026)

- Een flag opslaan zegt nu welke flag het verwacht te vervangen. Staat er een andere, dan verandert de server niets en vraagt de kaart: die van je teamgenoot houden of de jouwe opslaan.
- Het is dezelfde aanpak als bij het vastgezette bericht. Voor één tekst die twee mensen tegelijk kunnen invullen werkt samenvoegen niet, een controle op "wat zag jij het laatst" wel.
- De flag van de teamgenoot staat alleen op de kaart, niet in een melding bovenaan en niet in de opslag van de browser. Een geheim hoort op zo min mogelijk plekken te komen.
- Eén geval is bewust open gebleven: twee mensen die allebei een eerste flag opslaan. Dat sluiten betekent drie bestaande tests aanpassen, en dat doe ik niet zonder de eigenaar.
- Volgende keer bouw ik zo'n controle meteen mee met het veld, in plaats van twee rondes later.

## Ronde tweeëndertig: een afgelopen event (25 december 2026)

- Ik heb het grote event als admin beëindigd en daarna als lid gebruikt. Dat leverde in tien minuten drie fouten op die geen enkele test had gevonden.
- De grafiek en de score telden niet hetzelfde: wat na het einde als opgelost werd gemarkeerd, stond wel in de score maar niet in de grafiek. Het laatste punt van de grafiek telt nu alles.
- De samenvatting noemt de timers die nog lopen, en het capaciteitspaneel waarschuwt na het einde niet meer voor overbelasting. Een waarschuwing waar je niets meer mee kunt doen is ruis.
- De assistent beantwoordt nu of het team op koers ligt, met dezelfde rekensom als de grafiek, zodat ze elkaar niet tegenspreken.
- Volgende keer loop ik elke toestand van een event (nog niet begonnen, bezig, afgelopen) meteen na bij een nieuwe functie, in plaats van alleen de toestand waarin ik hem bouw.

## Ronde drieëndertig: voor de start en na het einde (25 december 2026)

- Ik heb een event gemaakt dat over drie uur begint en het gebruikt naast het afgelopen event. Vier panelen en de assistent zeiden dingen die niet klopten, zoals "geen open challenges" terwijl er een open stond.
- De server geeft buiten het event bewust een leeg plan en een lege aandachtslijst terug. De pagina las "leeg" als "niets aan de hand". Leeg en "niet gecontroleerd" zijn twee verschillende dingen en moeten ook anders klinken.
- Eén bestaande test hing ongemerkt af van de datum van vandaag. Die heeft nu een vaste klok. Dat heb ik apart gemeld, want het is een wijziging in een bestaande test.
- Het antwoord van de assistent over aandachtspunten na het einde is blijven staan, omdat twee tests de oude zin vastleggen.
- Volgende keer geef ik elke test met een datum meteen een vaste klok.
